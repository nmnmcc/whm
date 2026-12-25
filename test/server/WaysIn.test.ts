import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Exit, Option, Redacted, Ref, Schema, String, Struct } from "effect";
import { TestClock } from "effect/testing";

import { Refused } from "#domain/Errors";
import type { Message } from "#domain/Message";
import type { Person } from "#domain/Person";
import type { SignInEvent } from "#domain/Sessions";
import { Email } from "#domain/Text";
import type { SignInChange } from "#domain/Vocabulary";
import { Actor } from "#server/Actor";
import * as Credentials from "#server/Credentials";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Entrance from "#server/Entrance";
import { inquiry, known, operation } from "#server/Operation";
import * as SecondSteps from "#server/SecondSteps";
import * as Totp from "#server/security/Totp";
import * as Sessions from "#server/Sessions";
import * as SignInLog from "#server/SignInLog";

import * as Device from "../support/device.ts";
import { overtaken } from "../support/overtaken.ts";
import * as World from "../support/world.ts";

const ada = Email.make("ada@example.com");
const grace = Email.make("grace@example.com");
const root = Email.make("root@example.com");
const password = Redacted.make("correct horse battery");
const wrong = Redacted.make("staple battery horse");

const home = "198.51.100.7";
const at = (ip: string) => Effect.provideService(Actor, { _tag: "Guest", ip } as const);

/** Why something was refused, or else that it was not. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

const signUp = (email = ada) => World.signUp({ email, password }).pipe(at(home));
const viewOf = (person: Person) => inquiry(Credentials.view(person));
const withPassword = (typed = password) =>
  outcome(Entrance.signIn("customer", { email: ada, password: typed }).pipe(at(home)));
const askForCode = Entrance.requestCode({ email: ada, purpose: "sign_in" }).pipe(at(home));

const addPasskey = (person: Person, device: Device.Device) =>
  Effect.gen(function* () {
    const created = device.create(yield* inquiry(SecondSteps.proposePasskey(person)));
    return yield* operation(SecondSteps.addPasskey(person, { name: "Laptop", created }));
  });
const removePasskeys = (person: Person) =>
  Effect.flatMap(viewOf(person), ({ passkeys }) =>
    Effect.forEach(passkeys, ({ id }) => outcome(operation(SecondSteps.removePasskey(person, id)))),
  );
const removePassword = (person: Person, here: Redacted.Redacted) => operation(Credentials.removePassword(person, here));

const addAuthenticator = (person: Person) =>
  Effect.gen(function* () {
    const { secret } = yield* inquiry(SecondSteps.proposeTotp(person));
    const codes = yield* operation(
      SecondSteps.enableTotp(person, {
        secret,
        code: yield* Totp.code(secret).pipe(Effect.map((digits) => Redacted.make(digits))),
      }),
    );
    return { codes, secret };
  });

/** What everybody was sent so far, in order. */
const sent = Effect.gen(function* () {
  yield* World.work;
  const { mails } = yield* World.Outside;
  return yield* Ref.get(mails);
});
const kindsSent = Effect.map(sent, (all) => Array.map(all, ({ _tag }): Message["_tag"] => _tag));
/** Of which changes of how they sign in people were told. */
const told = Effect.map(sent, (all) =>
  Array.flatMap(all, (message): ReadonlyArray<SignInChange> =>
    message._tag === "SignInChanged" ? [message.change] : [],
  ),
);

layer(World.layer, { buildPerTest: true })("What somebody signs in with", (test) => {
  test.effect("is never taken away as a whole, whichever part goes first", () =>
    Effect.gen(function* () {
      const { person, token } = yield* signUp();
      const { id } = person;
      World.isWith(yield* viewOf(person), { mailCodes: true, onlyWay: null });

      yield* operation(Credentials.allowMailCodes(id, false));
      World.isWith(yield* viewOf(person), { mailCodes: false, onlyWay: "password" });
      assert.strictEqual(yield* outcome(removePassword(person, token)), "last_way_in");
      assert.strictEqual(yield* withPassword(), "done");

      yield* operation(Credentials.allowMailCodes(id, true));
      yield* removePassword(person, token);
      World.isWith(yield* viewOf(person), { passwordSince: null, onlyWay: "mail" });
      assert.strictEqual(yield* withPassword(), "credentials_wrong");
      assert.strictEqual(yield* outcome(operation(Credentials.allowMailCodes(id, false))), "last_way_in");

      yield* addPasskey(person, Device.make("one that knows its owner"));
      yield* operation(Credentials.allowMailCodes(id, false));
      World.isWith(yield* viewOf(person), { onlyWay: "passkey" });
      assert.deepStrictEqual(yield* removePasskeys(person), ["last_way_in"]);
    }),
  );

  test.effect("is not a passkey that lets in whoever finds it", () =>
    Effect.gen(function* () {
      const { person, token } = yield* signUp();
      yield* addPasskey(person, Device.make("a simple key", { verifies: false }));
      yield* operation(Credentials.allowMailCodes(person.id, false));
      assert.strictEqual(yield* outcome(removePassword(person, token)), "last_way_in");
      assert.deepStrictEqual(yield* removePasskeys(person), ["done"]);
    }),
  );

  test.effect("is left with one part when two go at the same time", () =>
    Effect.gen(function* () {
      const { person, token } = yield* signUp();
      const both = yield* Effect.all(
        [outcome(removePassword(person, token)), outcome(operation(Credentials.allowMailCodes(person.id, false)))],
        { concurrency: 2 },
      );
      assert.sameMembers(both, ["done", "last_way_in"]);
    }),
  );

  test.effect("is for an administrator the password or a passkey", () =>
    Effect.gen(function* () {
      const person = yield* World.installed({ name: "Root", email: root, password });
      const token = yield* World.entered("staff", { email: root, password }).pipe(at(home));
      World.isWith(yield* viewOf(person), { mailCodes: null, onlyWay: "password" });
      assert.strictEqual(yield* outcome(removePassword(person, token)), "last_way_in");
      const device = Device.make("laptop");
      yield* addPasskey(person, device);
      yield* removePassword(person, token);
      const request = yield* Entrance.requestPasskey("staff").pipe(at(home));
      yield* Entrance.signInWithPasskey("staff", device.show(request)).pipe(at(home));
      assert.deepStrictEqual(yield* removePasskeys(person), ["last_way_in"]);
      // Nor does the database let the only one go who may do everything.
      const forced = operation(
        Writer.use((writer) => writer.delete(tables.passkeys).where(eq(tables.passkeys.adminId, person.id))),
      );
      assert.isTrue(Exit.isFailure(yield* Effect.exit(forced)));
      assert.lengthOf((yield* viewOf(person)).passkeys, 1);
    }),
  );

  test.effect("ends elsewhere with the password, which may be known to others", () =>
    Effect.gen(function* () {
      const { person, token } = yield* signUp();
      const elsewhere = yield* World.entered("customer", { email: ada, password }).pipe(at("203.0.113.9"));
      yield* removePassword(person, token);
      assert.isTrue(Option.isNone(yield* Sessions.userOf(elsewhere)));
      assert.isTrue(Option.isSome(yield* Sessions.userOf(token)));
      assert.deepStrictEqual(yield* told, ["password_removed"]);
    }),
  );

  test.effect("cannot be cut down by who has not shown that the address is theirs", () =>
    Effect.gen(function* () {
      const { person } = yield* World.comeUnproven({ email: ada, password }).pipe(at("203.0.113.66"));
      const { id } = person;
      assert.strictEqual(yield* outcome(operation(Credentials.allowMailCodes(id, false))), "email_not_verified");
      assert.strictEqual(
        yield* outcome(operation(Credentials.chooseNotice(person, "change", false))),
        "email_not_verified",
      );
      // Nor does the database keep such a thing.
      const forced = Writer.use((writer) =>
        writer.update(tables.users).set({ mailCodes: false }).where(eq(tables.users.id, id)),
      );
      assert.isTrue(Exit.isFailure(yield* Effect.exit(operation(forced))));
    }),
  );

  test.effect("has codes from mails again once staff have given somebody another address", () =>
    Effect.gen(function* () {
      const { person } = yield* signUp();
      yield* operation(Credentials.allowMailCodes(person.id, false));
      yield* operation(Credentials.moveUser(person.id, grace));
      const token = yield* Entrance.requestCode({ email: grace, purpose: "sign_in" }).pipe(at(home));
      World.isWith((yield* Entrance.enterCode(token, yield* World.lastCode).pipe(at(home))).answer, {
        _tag: "NewPassword",
      });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Codes from mails that somebody does without", (test) => {
  test.effect("are not sent, which only the mail tells", () =>
    Effect.gen(function* () {
      const { person } = yield* signUp();
      const stranger = yield* Entrance.requestCode({ email: grace, purpose: "sign_in" }).pipe(at(home));
      yield* operation(Credentials.allowMailCodes(person.id, false));
      const token = yield* askForCode;
      const own = yield* inquiry(Entrance.begun("customer", token));
      const strange = yield* inquiry(Entrance.begun("customer", stranger));
      assert.strictEqual(own._tag, "Code");
      assert.deepStrictEqual({ ...own, email: "" }, { ...strange, email: "" });
      assert.deepStrictEqual(yield* told, ["mail_codes_off"]);
      assert.strictEqual((yield* kindsSent).at(-1), "MailCodesOff");
      // For whoever guesses it is a code like any other.
      assert.strictEqual(
        yield* outcome(Entrance.enterCode(token, Redacted.make("000000")).pipe(at(home))),
        yield* outcome(Entrance.enterCode(stranger, Redacted.make("000000")).pipe(at(home))),
      );
    }),
  );

  test.effect("do not work either if they were sent before, for whatever they were asked for", () =>
    Effect.gen(function* () {
      const { person } = yield* signUp();
      const token = yield* askForCode;
      const code = yield* World.lastCode;
      const resetting = yield* Entrance.requestCode({ email: ada, purpose: "password" }).pipe(at(home));
      const another = yield* World.lastCode;
      yield* operation(Credentials.allowMailCodes(person.id, false));
      assert.strictEqual(yield* outcome(Entrance.enterCode(token, code).pipe(at(home))), "sign_in_expired");
      assert.strictEqual(yield* outcome(Entrance.enterCode(resetting, another).pipe(at(home))), "sign_in_expired");
    }),
  );

  test.effect("let nobody in who enters one at the same moment", () =>
    Effect.gen(function* () {
      const { person } = yield* signUp();
      const token = yield* askForCode;
      const code = yield* World.lastCode;
      const entering = outcome(Entrance.enterCode(token, code).pipe(at(home)));
      const late = yield* overtaken(person, Credentials.allowMailCodes(person.id, false), entering);
      assert.strictEqual(late, "sign_in_expired");
    }),
  );
});

/** Uses a recovery code as the second step. */
const using = (code: Redacted.Redacted | undefined) =>
  Effect.gen(function* () {
    const { token } = yield* Entrance.signIn("customer", { email: ada, password });
    return yield* Entrance.showSecondStep("customer", token, { code: code ?? Redacted.make("") });
  }).pipe(at(home), outcome);

const keepingAs = (person: Person, proposal: Redacted.Redacted) =>
  outcome(operation(SecondSteps.renewCodes(person, { proposal })));

layer(World.layer, { buildPerTest: true })("Recovery codes that somebody is shown", (test) => {
  test.effect("change nothing before they are kept, and take the place of the others then", () =>
    Effect.gen(function* () {
      const { person } = yield* signUp();
      const { codes: old } = yield* addAuthenticator(person);
      const { codes, proposal } = yield* inquiry(SecondSteps.proposeCodes(person));
      assert.lengthOf(Array.dedupe(Array.map(codes, (code) => Redacted.value(code))), 10);
      assert.strictEqual(yield* using(codes[0]), "totp_wrong");
      assert.strictEqual(yield* using(old[0]), "done");
      yield* operation(SecondSteps.renewCodes(person, { proposal }));
      World.isWith(yield* viewOf(person), { codesLeft: 10 });
      assert.strictEqual(yield* using(old[1]), "totp_wrong");
      assert.strictEqual(yield* using(codes[0]), "done");
    }),
  );

  test.effect("are kept once, so that a code that was used stays so", () =>
    Effect.gen(function* () {
      const { person } = yield* signUp();
      yield* addAuthenticator(person);
      const { codes, proposal } = yield* inquiry(SecondSteps.proposeCodes(person));
      const keeping = keepingAs(person, proposal);
      assert.sameMembers(yield* Effect.all([keeping, keeping], { concurrency: 2 }), ["done", "recovery_codes_expired"]);
      assert.strictEqual(yield* using(codes[0]), "done");
      assert.strictEqual(yield* keeping, "recovery_codes_expired");
      assert.strictEqual(yield* using(codes[0]), "totp_wrong");
    }),
  );

  test.effect("are those that wsctl made for them, within an hour", () =>
    Effect.gen(function* () {
      const { person } = yield* signUp();
      const other = yield* signUp(grace);
      yield* addAuthenticator(person);
      yield* addAuthenticator(other.person);
      const { proposal } = yield* inquiry(SecondSteps.proposeCodes(person));
      assert.strictEqual(yield* keepingAs(other.person, proposal), "recovery_codes_expired");
      const text = Redacted.value(proposal);
      const changed = `${String.slice(0, -4)(text)}${String.takeRight(4)(text) === "AAAA" ? "BBBB" : "AAAA"}`;
      const forged = yield* Effect.forEach([changed, "", "not from here", "****"], (sealed) =>
        keepingAs(person, Redacted.make(sealed)),
      );
      assert.deepStrictEqual(Array.dedupe(forged), ["recovery_codes_expired"]);
      yield* TestClock.adjust("61 minutes");
      assert.strictEqual(yield* keepingAs(person, proposal), "recovery_codes_expired");
    }),
  );
});

const countOf = (kind: Message["_tag"]) =>
  Effect.map(kindsSent, (all) => Array.filter(all, (one) => one === kind).length);

layer(World.layer, { buildPerTest: true })("Mails about signing in", (test) => {
  test.effect("end only with one that says so, and never those about what is grave", () =>
    Effect.gen(function* () {
      const { person, token } = yield* signUp();
      const choose = (isWanted: boolean) => operation(Credentials.chooseNotice(person, "change", isWanted));
      yield* choose(false);
      yield* choose(false);
      assert.deepStrictEqual(yield* told, ["notices"]);
      const { codes } = yield* addAuthenticator(person);
      yield* Credentials.changePassword(person, wrong, token);
      assert.deepStrictEqual(yield* told, ["notices"]);

      const { token: half } = yield* Entrance.signIn("customer", { email: ada, password: wrong }).pipe(at(home));
      const code = yield* known(Effect.succeed(codes[0]));
      yield* Entrance.showSecondStep("customer", half, { code }).pipe(at(home));
      assert.deepStrictEqual(yield* told, ["notices", "recovery_code_used"]);
      // To have more of them needs no mail.
      yield* choose(true);
      yield* operation(SecondSteps.disableTotp(person));
      assert.deepStrictEqual(yield* told, ["notices", "recovery_code_used", "authenticator_removed"]);
    }),
  );

  test.effect("are not sent of what somebody does not want to hear of", () =>
    Effect.gen(function* () {
      const { person } = yield* signUp();
      const guessing = Effect.replicateEffect(withPassword(wrong), 11);
      yield* withPassword();
      assert.strictEqual(yield* countOf("NewSignIn"), 1);
      yield* operation(Credentials.chooseNotice(person, "new_browser", false));
      yield* operation(Credentials.chooseNotice(person, "wrong_tries", false));
      yield* withPassword();
      yield* guessing;
      assert.strictEqual(yield* countOf("NewSignIn"), 1);
      assert.strictEqual(yield* countOf("PasswordLocked"), 0);

      yield* TestClock.adjust("2 days");
      yield* operation(Credentials.chooseNotice(person, "wrong_tries", true));
      yield* guessing;
      assert.strictEqual(yield* countOf("PasswordLocked"), 1);
    }),
  );
});

const outcomes = (events: ReadonlyArray<SignInEvent>) => Array.map(events, Struct.get("outcome"));

layer(World.layer, { buildPerTest: true })("The log of signing in", (test) => {
  test.effect("says with what somebody came in or was refused, to them alone", () =>
    Effect.gen(function* () {
      const { person } = yield* signUp();
      const other = yield* signUp(grace);
      yield* TestClock.adjust("1 hour");
      yield* withPassword(wrong);
      yield* withPassword();
      const { secret } = yield* addAuthenticator(person);
      yield* TestClock.adjust("1 minute");
      const { token } = yield* Entrance.signIn("customer", { email: ada, password }).pipe(at("203.0.113.9"));
      yield* outcome(Entrance.showSecondStep("customer", token, { code: Redacted.make("000000") }).pipe(at(home)));
      const code = Redacted.make(yield* Totp.code(secret));
      yield* Entrance.showSecondStep("customer", token, { code }).pipe(at("203.0.113.9"));

      const events = yield* inquiry(SignInLog.recent(person));
      assert.deepStrictEqual(outcomes(events), [
        { _tag: "Entered", ways: ["password", "totp"] },
        { _tag: "Refused", guessed: "second_step", times: 1 },
        { _tag: "Entered", ways: ["password"] },
        { _tag: "Refused", guessed: "password", times: 1 },
        { _tag: "Entered", ways: ["mail"] },
      ]);
      assert.strictEqual(events[0]?.ip, "203.0.113.9");
      assert.deepStrictEqual(outcomes(yield* inquiry(SignInLog.recent(other.person))), [
        { _tag: "Entered", ways: ["mail"] },
      ]);

      const { lastUses } = yield* viewOf(person);
      assert.isNull(lastUses.recovery_code);
      assert.deepStrictEqual(lastUses.password, lastUses.totp);
      assert.isNotNull(lastUses.mail);
    }),
  );

  test.effect("is there for an administrator as well", () =>
    Effect.gen(function* () {
      const person = yield* World.installed({ name: "Root", email: root, password });
      const entering = (typed: Redacted.Redacted) =>
        outcome(Entrance.signIn("staff", { email: root, password: typed }).pipe(at(home)));
      yield* Effect.replicateEffect(entering(wrong), 2);
      yield* outcome(Entrance.signIn("staff", { email: root, password: wrong }).pipe(at("203.0.113.9")));
      yield* entering(password);
      // One after the other from the same place, they are one entry.
      assert.deepStrictEqual(outcomes(yield* inquiry(SignInLog.recent(person))), [
        { _tag: "Entered", ways: ["password"] },
        { _tag: "Refused", guessed: "password", times: 1 },
        { _tag: "Refused", guessed: "password", times: 2 },
      ]);
    }),
  );
});
