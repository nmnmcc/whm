import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Option, Redacted, Schema, String, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { CodeRequest, SecondStep } from "#domain/Credentials";
import { Refused } from "#domain/Errors";
import type { Person } from "#domain/Person";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Credentials from "#server/Credentials";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Entrance from "#server/Entrance";
import * as Logins from "#server/Logins";
import { inquiry, operation } from "#server/Operation";
import * as SecondSteps from "#server/SecondSteps";
import * as Totp from "#server/security/Totp";
import * as Sessions from "#server/Sessions";
import * as SignIns from "#server/SignIns";

import * as Desk from "../support/desk.ts";
import * as Device from "../support/device.ts";
import * as World from "../support/world.ts";

const ada = Email.make("ada@example.com");
const nobody = Email.make("nobody@example.com");
const root = Email.make("root@example.com");
const password = Redacted.make("correct horse battery");
const other = Redacted.make("staple battery horse");

const here = "198.51.100.7";
const at = (ip: string) => Effect.provideService(Actor, { _tag: "Guest", ip } as const);

const register = () => World.signUp({ email: ada, password }).pipe(at(here));

/** Why something was refused, with how many tries are left, or else that it was not. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string =>
      Schema.is(Refused)(error)
        ? `${error.rule}${error.triesLeft === undefined ? "" : ` ${error.triesLeft}`}`
        : error._tag,
    onSuccess: () => "done",
  });

const signIn = (typed = password, email = ada) => Entrance.signIn("customer", { email, password: typed });
const request = (email = ada, purpose: CodeRequest["purpose"] = "sign_in") => Entrance.requestCode({ email, purpose });

/** Six digits that are not those of the mail. */
const another = (code: Redacted.Redacted) => Redacted.make(Redacted.value(code) === "000000" ? "000001" : "000000");

const isIn = (token: Redacted.Redacted) => Effect.map(Sessions.customerOf(token, ""), Option.isSome);

const begun = (token: Redacted.Redacted) => inquiry(Entrance.begun("customer", token));

/** Asks for a code and enters it. */
const withCode = (purpose?: CodeRequest["purpose"]) =>
  Effect.gen(function* () {
    const token = yield* request(ada, purpose);
    return yield* Entrance.enterCode(token, yield* World.lastCode);
  });

const choose = (token: Redacted.Redacted, endsOthers = true, chosen = other) =>
  Entrance.resetPassword({ token: null, key: { password: chosen }, endsOthers }, token);

const withAuthenticator = (person: Person) =>
  Effect.gen(function* () {
    const { secret } = yield* inquiry(SecondSteps.proposeTotp(person));
    const code = Effect.map(Totp.code(secret), (digits) => Redacted.make(digits));
    yield* operation(SecondSteps.enableTotp(person, { secret, code: yield* code }));
    // Each works once.
    yield* TestClock.adjust("1 minute");
    return { shown: Effect.map(code, (digits): SecondStep => ({ code: digits })) };
  });

/** All that somebody sees who asks for codes for an address, and guesses. */
const course = (email: Email) =>
  Effect.gen(function* () {
    const token = yield* request(email);
    const { _tag, ...seen } = yield* begun(token);
    const guesses = yield* Effect.replicateEffect(outcome(Entrance.enterCode(token, Redacted.make("0"))), 6);
    const requests = yield* Effect.replicateEffect(outcome(request(email)), 10);
    return { _tag, fields: Struct.keys(seen), guesses, requests };
  });

/** Asks for a code from somewhere else. */
const requestFrom = (ip: string, email = ada) => outcome(request(email).pipe(at(ip)));

layer(World.layer, { buildPerTest: true })("A code from a mail", (test) => {
  test.effect("lets in whoever asked for it, once", () =>
    Effect.gen(function* () {
      yield* register();
      const token = yield* request();
      World.isWith(yield* begun(token), { _tag: "Code", email: ada, purpose: "sign_in" });
      const code = yield* World.lastCode;
      const { answer, token: session } = yield* Entrance.enterCode(token, code);
      assert.strictEqual(answer._tag, "Entered");
      assert.isTrue(yield* isIn(session));
      assert.strictEqual(yield* outcome(Entrance.enterCode(token, code)), "sign_in_expired");
      assert.deepStrictEqual(yield* begun(token), { _tag: "Nothing" });
    }).pipe(at(here)),
  );

  test.effect("is worth nothing in any other browser, nor with an older request", () =>
    Effect.gen(function* () {
      yield* register();
      const old = yield* request();
      const first = yield* World.lastCode;
      const token = yield* request();
      const second = yield* World.lastCode;
      // The same digits may come twice, but not with the same token.
      if (Redacted.value(first) !== Redacted.value(second)) {
        assert.strictEqual(yield* outcome(Entrance.enterCode(old, second)), "code_wrong 4");
      }
      assert.strictEqual(yield* outcome(Entrance.enterCode(Redacted.make("made up"), second)), "sign_in_expired");
      assert.strictEqual(yield* outcome(Entrance.enterCode(Redacted.make(""), second)), "sign_in_expired");
      assert.strictEqual(yield* outcome(Entrance.enterCode(token, second)), "done");
    }).pipe(at(here)),
  );

  test.effect("can be guessed five times, also by many at once", () =>
    Effect.gen(function* () {
      yield* register();
      const token = yield* request();
      const code = yield* World.lastCode;
      const guess = outcome(Entrance.enterCode(token, another(code)));
      assert.deepStrictEqual(
        yield* Effect.replicateEffect(guess, 5),
        Array.map([4, 3, 2, 1, 0], (left) => `code_wrong ${left}`),
      );
      assert.strictEqual(yield* outcome(Entrance.enterCode(token, code)), "sign_in_expired");

      yield* TestClock.adjust("1 day");
      const next = yield* request();
      const guesses = Array.replicate(outcome(Entrance.enterCode(next, another(yield* World.lastCode))), 20);
      const answers = yield* Effect.all(guesses, { concurrency: "unbounded" });
      assert.lengthOf(Array.filter(answers, String.startsWith("code_wrong")), 5);
    }).pipe(at(here)),
  );

  test.effect("is good for ten minutes", () =>
    Effect.gen(function* () {
      yield* register();
      const token = yield* request();
      const code = yield* World.lastCode;
      yield* TestClock.adjust("10 minutes");
      assert.deepStrictEqual(yield* begun(token), { _tag: "Nothing" });
      assert.strictEqual(yield* outcome(Entrance.enterCode(token, code)), "sign_in_expired");
    }).pipe(at(here)),
  );

  test.effect("is asked for with an address that is nobody’s just as well, and tells nothing", () =>
    Effect.gen(function* () {
      yield* register();
      // Their own mails are counted as well, and those of today are no part of what a stranger sees.
      yield* TestClock.adjust("1 day");
      const forNobody = yield* course(nobody);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("SignInCode"), 0);
      assert.deepStrictEqual(forNobody, yield* course(ada));
      assert.strictEqual(forNobody.requests.at(-1), "TooMany");
    }).pipe(at(here)),
  );

  test.effect("is not sent without end, and whoever else asks for some does not keep the owner from theirs", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      // The addresses of one network are those of one stranger.
      const answers = yield* Effect.forEach(Array.range(1, 11), (visitor) => requestFrom(`203.0.113.${visitor}`));
      assert.deepStrictEqual(answers, [...Array.replicate("done", 10), "TooMany"]);
      assert.strictEqual(yield* outcome(request()), "done");
      yield* Effect.forEach(Array.range(1, 9), (network) => requestFrom(`192.0.${network}.1`));
      assert.strictEqual(yield* outcome(request()), "TooMany");
      assert.strictEqual(yield* outcome(request().pipe(World.knowing(person))), "done");
      // Tries come back as time passes, but not so many that they would fill a mailbox over the day.
      const day = yield* Effect.forEach(Array.range(1, 24), (hour) =>
        Effect.andThen(TestClock.adjust("1 hour"), Effect.replicateEffect(requestFrom(`192.0.${hour}.1`), 5)),
      );
      assert.isAtMost(Array.length(Array.filter(Array.flatten(day), (answer) => answer === "done")), 20);
    }).pipe(at(here)),
  );

  test.effect("is asked for from one network a hundred times at most, whatever the addresses are", () =>
    Effect.gen(function* () {
      const each = (index: number) => requestFrom(here, Email.make(`visitor${index}@example.com`));
      yield* Effect.forEach(Array.range(1, 100), each, { discard: true });
      assert.strictEqual(yield* each(101), "TooMany");
      assert.strictEqual(yield* requestFrom("203.0.113.5"), "done");
    }),
  );

  test.effect("does not take the place of the second step", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      const { shown } = yield* withAuthenticator(person);
      const { answer, token } = yield* withCode();
      assert.deepStrictEqual(answer, {
        _tag: "SecondStep",
        email: ada,
        hasAuthenticator: true,
        hasPasskeys: false,
      });
      assert.isFalse(yield* isIn(token));
      assert.isTrue(yield* isIn(yield* Entrance.showSecondStep("customer", token, yield* shown)));
    }).pipe(at(here)),
  );

  test.effect("leads to a new password where the address was never shown to be theirs, which shuts out others", () =>
    Effect.gen(function* () {
      // Anybody can sign up with the address of somebody else.
      const stranger = yield* World.comeUnproven({ email: ada, password });
      const { answer, token } = yield* withCode();
      assert.strictEqual(answer._tag, "NewPassword");
      assert.isFalse(yield* isIn(token));
      // They are out at once, whether or not the owner goes on.
      assert.isFalse(yield* isIn(stranger.token));
      assert.isNotNull((yield* Logins.byPerson(stranger.person)).verifiedAt);
      assert.strictEqual(yield* outcome(signIn()), "credentials_wrong 9");
      World.isWith(yield* begun(token), { _tag: "NewPassword", email: ada, devices: 0 });
      assert.isTrue(yield* isIn((yield* choose(token, false)).token));
    }).pipe(at(here)),
  );

  test.effect("shows nothing of an address that staff have entered, until the second step is shown as well", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      const { shown } = yield* withAuthenticator(person);
      const next = Email.make("countess@example.com");
      yield* operation(Credentials.moveUser(person.id, next));
      const isProven = Effect.map(Logins.byPerson(person), ({ verifiedAt }) => verifiedAt !== null);
      const token = yield* request(next);
      const step = yield* Entrance.enterCode(token, yield* World.lastCode);
      assert.strictEqual(step.answer._tag, "SecondStep");
      assert.isFalse(yield* isProven);
      yield* Entrance.showSecondStep("customer", step.token, yield* shown);
      assert.isTrue(yield* isProven);
    }).pipe(at(here)),
  );
});

layer(World.layer, { buildPerTest: true })("Whoever has forgotten the password", (test) => {
  test.effect("chooses another with a code, and ends the other sessions or not", () =>
    Effect.gen(function* () {
      const { token: elsewhere } = yield* register();
      const first = yield* withCode("password");
      World.isWith(yield* begun(first.token), { _tag: "NewPassword", email: ada, devices: 1 });
      const kept = yield* choose(first.token, false);
      World.isWith(kept, { realm: "customer", answer: { _tag: "Entered" } });
      assert.isTrue(yield* isIn(elsewhere));
      // The step was made, and nobody makes it again.
      assert.strictEqual(yield* outcome(choose(first.token)), "sign_in_expired");

      yield* choose((yield* withCode("password")).token, true, Redacted.make("horse correct staple"));
      assert.isFalse(yield* isIn(elsewhere));
      assert.isFalse(yield* isIn(kept.token));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("SignInChanged"), 2);
    }).pipe(at(here)),
  );

  test.effect("has a passkey take its place, and gets recovery codes for that", () =>
    Effect.gen(function* () {
      const { person, token: elsewhere } = yield* register();
      const device = Device.make("laptop");
      const { token } = yield* withCode("password");
      World.isWith(yield* begun(token), { hasSecondStep: false });
      const passkey = device.create(yield* inquiry(Entrance.proposePasskeyInstead(null, token)));
      const chosen = Entrance.resetPassword({ token: null, key: { passkey }, endsOthers: true }, token);
      const { answer, codes, token: session } = yield* chosen;
      assert.strictEqual(answer._tag, "Entered");
      assert.lengthOf(codes, 10);
      assert.isTrue(yield* isIn(session));
      assert.isFalse(yield* isIn(elsewhere));
      assert.isNull((yield* Logins.byPerson(person)).passwordHash);
      // Nobody gets in with the password any more, and the code has done its work.
      assert.strictEqual(yield* outcome(signIn()), "credentials_wrong 9");
      assert.strictEqual(yield* outcome(chosen), "sign_in_expired");
      const shown = device.show(yield* Entrance.requestPasskey("customer"));
      assert.isTrue(yield* isIn(yield* Entrance.signInWithPasskey("customer", shown)));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("SignInChanged"), 2);
    }).pipe(at(here)),
  );

  test.effect("makes no passkey in place of a second step, whenever that was set up", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      const device = Device.make("laptop");
      const { token } = yield* withCode("password");
      const passkey = device.create(yield* inquiry(Entrance.proposePasskeyInstead(null, token)));
      yield* withAuthenticator(person);
      World.isWith(yield* begun(token), { hasSecondStep: true });
      assert.strictEqual(yield* outcome(inquiry(Entrance.proposePasskeyInstead(null, token))), "second_step_first");
      const chosen = Entrance.resetPassword({ token: null, key: { passkey }, endsOthers: true }, token);
      assert.strictEqual(yield* outcome(chosen), "second_step_first");
      assert.lengthOf((yield* Logins.byPerson(person)).passkeys, 0);
    }).pipe(at(here)),
  );

  test.effect("still shows the second step", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      const { shown } = yield* withAuthenticator(person);
      const { answer, token } = yield* choose((yield* withCode("password")).token);
      assert.strictEqual(answer._tag, "SecondStep");
      assert.isFalse(yield* isIn(token));
      assert.isTrue(yield* isIn(yield* Entrance.showSecondStep("customer", token, yield* shown)));
    }).pipe(at(here)),
  );
});

layer(World.layer, { buildPerTest: true })("A sign-in that is under way", (test) => {
  test.effect("is over once the password was changed", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      const { shown } = yield* withAuthenticator(person);
      const { token } = yield* signIn();
      yield* Credentials.changePassword(person, other, Redacted.make("")).pipe(at(here));
      const step = Effect.flatMap(shown, (code) => Entrance.showSecondStep("customer", token, code));
      assert.strictEqual(yield* outcome(step), "sign_in_expired");
    }).pipe(at(here)),
  );

  test.effect("is worth only what was shown, and only on its side", () =>
    Effect.gen(function* () {
      yield* World.installed({ name: "Root", email: root, password });
      const { person } = yield* register();
      const { shown } = yield* withAuthenticator(person);
      const { token } = yield* signIn();
      assert.isFalse(yield* isIn(token));
      assert.strictEqual(yield* outcome(choose(token)), "sign_in_expired");
      assert.strictEqual(yield* outcome(Entrance.enterCode(token, Redacted.make("000000"))), "sign_in_expired");
      const asStaff = Entrance.showSecondStep("staff", token, yield* shown);
      assert.strictEqual(yield* outcome(asStaff), "sign_in_expired");
      assert.deepStrictEqual(yield* inquiry(Entrance.begun("staff", token)), { _tag: "Nothing" });
      // Two at once make one session of it.
      const twice = Array.replicate(outcome(Entrance.showSecondStep("customer", token, yield* shown)), 2);
      const answers = yield* Effect.all(twice, { concurrency: 2 });
      assert.lengthOf(
        Array.filter(answers, (answer) => answer === "done"),
        1,
      );
    }).pipe(at(here)),
  );

  test.effect("ends after fifteen minutes, and when the browser wants to begin again", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      yield* withAuthenticator(person);
      const { token } = yield* signIn();
      World.isWith(yield* begun(token), { _tag: "SecondStep", email: ada });
      yield* operation(SignIns.end(token));
      assert.deepStrictEqual(yield* begun(token), { _tag: "Nothing" });
      const { token: next } = yield* signIn();
      yield* TestClock.adjust("15 minutes");
      assert.deepStrictEqual(yield* begun(next), { _tag: "Nothing" });
    }).pipe(at(here)),
  );

  test.effect("leaves nothing in the database with which somebody could go on", () =>
    Effect.gen(function* () {
      yield* register();
      const token = yield* request();
      const code = yield* World.lastCode;
      const rows = yield* Database.use(({ read }) => read.select().from(tables.signIns));
      assert.lengthOf(rows, 1);
      const text = yield* Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown))(rows);
      assert.notInclude(text, Redacted.value(token));
      assert.notInclude(text, `"${Redacted.value(code)}"`);
    }).pipe(at(here)),
  );

  test.effect("lets in nobody whose access staff have closed meanwhile", () =>
    Effect.gen(function* () {
      const admin = yield* World.installed({ name: "Root", email: root, password });
      const { shown } = yield* withAuthenticator(admin);
      const { token } = yield* Entrance.signIn("staff", { email: root, password });
      // Somebody has to be left who may do everything.
      yield* Desk.addAdmin("Bea");
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.admins).set({ disabled: true }).where(eq(tables.admins.id, admin.id)),
        ),
      );
      const step = Effect.flatMap(shown, (code) => Entrance.showSecondStep("staff", token, code));
      assert.strictEqual(yield* outcome(step), "account_closed");
      assert.strictEqual(
        yield* outcome(Entrance.signIn("staff", { email: root, password }).pipe(at("203.0.113.5"))),
        "account_closed",
      );
    }).pipe(at(here)),
  );
});
