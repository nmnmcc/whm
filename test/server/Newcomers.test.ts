/** How somebody new gets an account, and what somebody else can do with an address or a browser that is not theirs. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Redacted, Ref, Schema, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { Registration } from "#domain/Accounts";
import { Refused } from "#domain/Errors";
import { CountryCode, Email, HostName } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Actor } from "#server/Actor";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Entrance from "#server/Entrance";
import * as Logins from "#server/Logins";
import * as MailDomains from "#server/MailDomains";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as SecondSteps from "#server/SecondSteps";
import { Passwords } from "#server/security/Passwords";
import * as Sessions from "#server/Sessions";

import * as Device from "../support/device.ts";
import * as World from "../support/world.ts";

const ada = Email.make("ada@example.com");
const nobody = Email.make("nobody@example.com");
const password = Redacted.make("correct horse battery");

const at = (ip: string) => Effect.provideService(Actor, { _tag: "Guest", ip } as const);
const here = at("198.51.100.7");

/** Why something was refused, with how many tries are left, or else that it was not. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string =>
      Schema.is(Refused)(error)
        ? `${error.rule}${error.triesLeft === undefined ? "" : ` ${error.triesLeft}`}`
        : error._tag,
    onSuccess: () => "done",
  });

const request = (email = ada) => Entrance.requestAccountCode({ email, language: "de" });
const register = (token: Redacted.Redacted, values: Partial<Registration> = {}) =>
  Accounts.register(token, { ...World.newcomer, key: { password }, ...values });

const begun = (token: Redacted.Redacted) => inquiry(Entrance.begun("customer", token));
const isIn = (token: Redacted.Redacted) => Effect.map(Sessions.customerOf(token, ""), Option.isSome);

const accounts = Database.use(({ read }) => read.$count(tables.customers));
const userAt = (email: Email) =>
  Database.use(({ read }) => known(read.query.users.findFirst({ where: { email } }))).pipe(
    Effect.flatMap(({ id }) => inquiry(Logins.byPerson({ _tag: "User", id }))),
  );

/** The mails that went out so far, by what they are about. */
const sent = Effect.gen(function* () {
  yield* World.work;
  const { mails } = yield* World.Outside;
  return Array.map(yield* Ref.get(mails), Struct.get("_tag"));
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

layer(World.layer, { buildPerTest: true })("Whoever wants an account", (test) => {
  test.effect("shows with a code that the address is theirs, and is signed in once they have said who they are", () =>
    Effect.gen(function* () {
      const asked = yield* request();
      World.isWith(yield* begun(asked), { _tag: "Code", email: ada, purpose: "account" });
      const { answer, token } = yield* Entrance.enterCode(asked, yield* World.lastCode);
      assert.deepStrictEqual(answer, { _tag: "NewAccount", email: ada });
      World.isWith(yield* begun(token), { _tag: "NewAccount", email: ada });
      assert.isFalse(yield* isIn(token));
      assert.strictEqual(yield* accounts, 0);

      const { codes, token: session } = yield* register(token);
      assert.isTrue(yield* isIn(session));
      assert.isEmpty(codes);
      assert.isNotNull((yield* userAt(ada)).verifiedAt);
      // Nobody has to follow a link after that.
      assert.deepStrictEqual(yield* sent, ["AccountCode", "Welcome"]);
      // It was good for one account.
      assert.strictEqual(yield* outcome(register(token)), "sign_in_expired");
    }).pipe(here),
  );

  test.effect("is not told whether somebody has the address, only whoever reads the mails there is", () =>
    Effect.gen(function* () {
      yield* World.signUp({ email: ada, password });
      yield* TestClock.adjust("1 day");
      const before = yield* sent;
      const forNobody = yield* course(nobody).pipe(at("203.0.113.1"));
      assert.deepStrictEqual(forNobody, yield* course(ada).pipe(at("192.0.2.1")));
      assert.strictEqual(forNobody.requests.at(-1), "TooMany");
      const mails = Array.drop(yield* sent, before.length);
      assert.deepStrictEqual(mails, [...Array.replicate("AccountCode", 10), ...Array.replicate("SignInCode", 10)]);
    }).pipe(here),
  );

  test.effect("is let into the account that they have already", () =>
    Effect.gen(function* () {
      yield* World.signUp({ email: ada, password });
      const { answer, token } = yield* Entrance.enterCode(yield* request(), yield* World.lastCode);
      assert.strictEqual(answer._tag, "Entered");
      assert.isTrue(yield* isIn(token));
      assert.strictEqual(yield* outcome(register(token)), "sign_in_expired");
      assert.strictEqual(yield* accounts, 1);
    }).pipe(here),
  );

  test.effect("gets none without the code, nor has wsctl work for it", () =>
    Effect.gen(function* () {
      const passwords = yield* Passwords;
      // To hash a password takes long on purpose, so strangers cannot have it done.
      const idle = Effect.provideService(Passwords, Passwords.of({ ...passwords, hash: () => Effect.die("Hashed") }));
      const waiting = yield* request();
      const forSignIn = yield* Entrance.requestCode({ email: nobody, purpose: "sign_in" });
      yield* Effect.forEach([Redacted.make("made up"), Redacted.make(""), waiting, forSignIn], (token) =>
        Effect.gen(function* () {
          assert.strictEqual(yield* outcome(idle(register(token))), "sign_in_expired");
          assert.strictEqual(yield* outcome(inquiry(SecondSteps.proposeFirstPasskey(token))), "sign_in_expired");
        }),
      );
      assert.strictEqual(yield* accounts, 0);
    }).pipe(here),
  );

  test.effect("has a quarter of an hour to say who they are", () =>
    Effect.gen(function* () {
      const token = yield* World.introduced(ada);
      yield* TestClock.adjust("15 minutes");
      assert.deepStrictEqual(yield* begun(token), { _tag: "Nothing" });
      assert.strictEqual(yield* outcome(register(token)), "sign_in_expired");
    }).pipe(here),
  );

  test.effect("gets one of two that are made with the same address at the same time", () =>
    Effect.gen(function* () {
      const both = [yield* World.introduced(ada), yield* World.introduced(ada)];
      const answers = yield* Effect.forEach(both, (token) => outcome(register(token)), { concurrency: "unbounded" });
      assert.sameMembers(answers, ["done", "users_email_taken"]);
      assert.strictEqual(yield* accounts, 1);
    }).pipe(here),
  );

  test.effect("signs in with a passkey from then on if they choose one, and gets codes for when it is lost", () =>
    Effect.gen(function* () {
      const device = Device.make("laptop");
      const token = yield* World.introduced(ada);
      const passkey = device.create(yield* inquiry(SecondSteps.proposeFirstPasskey(token)));
      const { codes } = yield* register(token, { key: { passkey } });
      assert.isAbove(codes.length, 5);
      const { passkeys, passwordHash } = yield* userAt(ada);
      assert.isNull(passwordHash);
      assert.lengthOf(passkeys, 1);
      // That they have made it themselves is no news to them.
      assert.notInclude(yield* sent, "SignInChanged");

      const shown = device.show(yield* Entrance.requestPasskey("customer"));
      assert.isTrue(yield* isIn(yield* Entrance.signInWithPasskey("customer", shown)));
    }).pipe(here),
  );

  test.effect("cannot use a passkey that was made for another account, or that is made up", () =>
    Effect.gen(function* () {
      const device = Device.make("laptop");
      const theirs = yield* World.introduced(nobody);
      const token = yield* World.introduced(ada);
      const offered = yield* inquiry(SecondSteps.proposeFirstPasskey(theirs));
      const own = yield* inquiry(SecondSteps.proposeFirstPasskey(token));
      const keep = (passkey: ReturnType<typeof device.create>) => outcome(register(token, { key: { passkey } }));
      assert.strictEqual(yield* keep(device.create(offered)), "passkey_refused");
      assert.strictEqual(yield* keep(device.create({ ...own, challenge: "bWFkZSB1cA" })), "passkey_refused");
      assert.strictEqual(yield* keep(device.create(own, { origin: "https://evil.example" })), "passkey_refused");
      assert.strictEqual(yield* accounts, 0);
      // What was refused has used nothing up.
      assert.strictEqual(yield* keep(device.create(own)), "done");
    }).pipe(here),
  );

  test.effect("is sent nothing where nobody can make an account, or not with that address", () =>
    Effect.gen(function* () {
      yield* operation(MailDomains.add({ domain: HostName.make("throwaway.example") }));
      assert.strictEqual(yield* outcome(request(Email.make("ada@throwaway.example"))), "email_domain_refused");
      const token = yield* World.introduced(ada);
      yield* World.setRules({ registration: "closed" });
      assert.strictEqual(yield* outcome(request(nobody)), "registration_closed");
      assert.strictEqual(yield* outcome(register(token)), "registration_closed");
      assert.strictEqual(yield* accounts, 0);
      assert.deepStrictEqual(yield* sent, ["AccountCode"]);
    }).pipe(here),
  );

  test.effect("says only in which country they are, until something needs to know more", () =>
    Effect.gen(function* () {
      const where = { country: CountryCode.make("DE"), area: "" };
      const { person } = yield* World.signUp({ email: ada, password }, { address: where });
      const { read } = yield* Database;
      const { id } = yield* known(read.query.customers.findFirst({ where: { ownerId: person.id } }));
      const { address } = yield* inquiry(ofAccount(id)(Accounts.view));
      assert.deepStrictEqual(address, where);
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(product)] });
      assert.strictEqual(invoice.total, 1000);
    }).pipe(here),
  );
});
