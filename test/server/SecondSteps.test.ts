import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Redacted, Ref, Schema, String, Struct } from "effect";
import { Base64Url } from "effect/encoding";
import { TestClock } from "effect/testing";

import type { Realm } from "#domain/Access";
import type { Confirmation, SecondStep, SignIn } from "#domain/Credentials";
import { Refused } from "#domain/Errors";
import { PasskeyCreated, PasskeyProof, type PasskeyRequest } from "#domain/Passkeys";
import type { Person } from "#domain/Person";
import { Email } from "#domain/Text";
import type { SignInChange } from "#domain/Vocabulary";
import { Actor } from "#server/Actor";
import * as Credentials from "#server/Credentials";
import * as Entrance from "#server/Entrance";
import * as Logins from "#server/Logins";
import { inquiry, known, operation } from "#server/Operation";
import * as SecondSteps from "#server/SecondSteps";
import * as Totp from "#server/security/Totp";
import * as Sessions from "#server/Sessions";
import * as Staff from "#server/Staff";

import * as Device from "../support/device.ts";
import * as World from "../support/world.ts";

const ada = Email.make("ada@example.com");
const root = Email.make("root@example.com");
const password = Redacted.make("correct horse battery");
const other = Redacted.make("staple battery horse");

const here = "198.51.100.7";
const fromHere = Effect.provideService(Actor, { _tag: "Guest", ip: here } as const);

const register = (email = ada) => Effect.map(World.signUp({ email, password }).pipe(fromHere), ({ person }) => person);

const install = World.installed({ name: "Root", email: root, password });

const signIn = (values: Partial<SignIn> = {}, realm: Realm = "customer", ip = here) =>
  Entrance.signIn(realm, { email: ada, password, ...values }).pipe(Effect.provideService(Actor, { _tag: "Guest", ip }));

/** Goes on with the second step. Answers the token of the session. */
const showing = (shown: SecondStep, values: Partial<SignIn> = {}, ip = here) =>
  Effect.flatMap(signIn(values, "customer", ip), ({ answer: { _tag }, token }) =>
    _tag === "SecondStep"
      ? Entrance.showSecondStep("customer", token, shown).pipe(Effect.provideService(Actor, { _tag: "Guest", ip }))
      : Effect.succeed(token),
  );

/** Why something was refused, or else how far someone has come. */
const answer = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

/** What a browser is asked for once the password was right. */
const requested = (values: Partial<SignIn> = {}, realm: Realm = "customer") =>
  Effect.flatMap(signIn(values, realm), ({ token }) => Entrance.requestSecondPasskey(realm, token).pipe(fromHere));

const withPasskey = (proof: PasskeyProof) => answer(showing({ passkey: proof }));
const alone = (proof: PasskeyProof, realm: Realm = "customer") =>
  Entrance.signInWithPasskey(realm, proof).pipe(fromHere);

/** Has a device make a passkey for someone. Answers their recovery codes, if it is the first one. */
const adding = (person: Person, device: Device.Device, changes: object = {}) =>
  Effect.gen(function* () {
    const offer = yield* inquiry(SecondSteps.proposePasskey(person));
    const created = device.create(offer, changes);
    return yield* operation(SecondSteps.addPasskey(person, { name: "Laptop", created }));
  });

/** What `toJSON` of a credential has besides what is needed. */
const written = ({ id, response }: { readonly id: string; readonly response: object }, more: object) => ({
  id,
  rawId: id,
  type: "public-key",
  authenticatorAttachment: "platform",
  clientExtensionResults: {},
  response: { ...response, ...more },
});

const passkeyOf = (person: Person) =>
  Effect.flatMap(inquiry(Credentials.view(person)), ({ passkeys }) => known(Effect.succeed(passkeys[0])));

/** What someone was told of, in order. */
const told = Effect.gen(function* () {
  yield* World.work;
  const { mails } = yield* World.Outside;
  return Array.flatMap(yield* Ref.get(mails), (message): ReadonlyArray<SignInChange> =>
    message._tag === "SignInChanged" ? [message.change] : [],
  );
});

const code = (secret: Redacted.Redacted) => Effect.map(Totp.code(secret), (digits) => Redacted.make(digits));

const withAuthenticator = (person: Person) =>
  Effect.gen(function* () {
    const { secret, uri } = yield* inquiry(SecondSteps.proposeTotp(person));
    const codes = yield* operation(SecondSteps.enableTotp(person, { secret, code: yield* code(secret) }));
    return { codes, secret, uri };
  });

layer(World.layer, { buildPerTest: true })("Two-step sign-in", (test) => {
  test.effect("is counted among those who would have to have it if it were demanded", () =>
    Effect.gen(function* () {
      const admin = yield* install;
      yield* withAuthenticator(yield* register());
      yield* adding(yield* register(Email.make("grace@example.com")), Device.make("laptop"));
      yield* register(Email.make("lena@example.com"));
      assert.deepStrictEqual(yield* inquiry(SecondSteps.shares), {
        staff: { some: 0, all: 1 },
        customers: { some: 2, all: 3 },
      });
      yield* withAuthenticator(admin);
      World.isWith((yield* inquiry(SecondSteps.shares)).staff, { some: 1, all: 1 });
    }),
  );

  test.effect("asks for the code of an authenticator, which works once", () =>
    Effect.gen(function* () {
      const person = yield* register();
      const { secret, uri } = yield* withAuthenticator(person);
      assert.include(Redacted.value(uri), encodeURIComponent(ada));
      const again = operation(SecondSteps.enableTotp(person, { secret, code: yield* code(secret) }));
      assert.strictEqual(yield* answer(again), "totp_wrong");
      assert.strictEqual(yield* answer(signIn({ password: other })), "credentials_wrong");
      World.isWith((yield* signIn()).answer, { _tag: "SecondStep", hasAuthenticator: true, hasPasskeys: false });
      const withCode = Effect.flatMap(code(secret), (typed) => answer(showing({ code: typed })));
      // The code that turned it on was used by that.
      assert.strictEqual(yield* withCode, "totp_wrong");
      yield* TestClock.adjust("1 minute");
      assert.strictEqual(yield* withCode, "done");
      assert.strictEqual(yield* withCode, "totp_wrong");
      yield* operation(SecondSteps.disableTotp(person));
      assert.strictEqual(yield* answer(signIn()), "done");
      assert.deepStrictEqual(yield* told, ["authenticator_added", "authenticator_removed"]);
    }),
  );

  test.effect("takes each recovery code once, however it is typed", () =>
    Effect.gen(function* () {
      const person = yield* register();
      const { codes } = yield* withAuthenticator(person);
      assert.lengthOf(codes, 10);
      const [first, second, third] = codes;
      const using = (typed: Redacted.Redacted | undefined) => answer(showing({ code: typed ?? Redacted.make("") }));
      assert.isDefined(first);
      // Two at the same time get in only once.
      const both = yield* Effect.all([using(first), using(first)], { concurrency: 2 });
      assert.sameMembers(both, ["done", "totp_wrong"]);
      assert.isDefined(second);
      const typed = Redacted.make(String.toUpperCase(String.replaceAll("-", " ")(Redacted.value(second))));
      assert.strictEqual(yield* using(typed), "done");
      World.isWith(yield* inquiry(Credentials.view(person)), { codesLeft: 8 });

      const { codes: others, proposal } = yield* inquiry(SecondSteps.proposeCodes(person));
      yield* operation(SecondSteps.renewCodes(person, { proposal }));
      assert.strictEqual(yield* using(third), "totp_wrong");
      assert.strictEqual(yield* using(others[0]), "done");

      // Without a second step there is nothing that they could stand in for.
      yield* operation(SecondSteps.disableTotp(person));
      World.isWith(yield* inquiry(Credentials.view(person)), { codesLeft: 0 });
      assert.strictEqual(yield* answer(inquiry(SecondSteps.proposeCodes(person))), "second_step_missing");
    }),
  );

  test.effect("cannot be guessed for long", () =>
    Effect.gen(function* () {
      const person = yield* register();
      yield* withAuthenticator(person);
      // It does not help to come from elsewhere each time.
      const guesses = yield* Effect.forEach(Array.range(1, 11), (visitor) =>
        answer(showing({ code: Redacted.make("abcd-efgh-jkmn-pqrs") }, {}, `198.51.100.${visitor}`)),
      );
      assert.deepStrictEqual(guesses, [...Array.replicate("totp_wrong", 10), "TooMany"]);
    }),
  );

  test.effect("takes a passkey of every kind that devices make", () =>
    Effect.gen(function* () {
      const person = yield* register();
      yield* Effect.forEach([-7, -8, -257] as const, (algorithm, index) =>
        Effect.gen(function* () {
          const device = Device.make(`device ${algorithm}`, { algorithm });
          const codes = yield* adding(person, device);
          assert.lengthOf(codes, index === 0 ? 10 : 0);
          const proof = device.show(yield* requested());
          assert.strictEqual(yield* withPasskey(proof), "done");
          // Whoever has seen it cannot use it again.
          assert.strictEqual(yield* withPasskey(proof), "passkey_refused");
          const request = yield* Entrance.requestPasskey("customer").pipe(fromHere);
          const token = yield* alone(device.show(request));
          assert.isTrue(Option.isSome(yield* Sessions.customerOf(token, "")));
        }),
      );
      const { lastUsedAt, name } = yield* passkeyOf(person);
      assert.strictEqual(name, "Laptop");
      assert.isNotNull(lastUsedAt);
    }),
  );

  test.effect("tells a browser which passkeys there are, and whether the device has to know who holds it", () =>
    Effect.gen(function* () {
      const person = yield* register();
      yield* adding(person, Device.make("laptop"));
      const laptop = [{ type: "public-key", id: Base64Url.encode("laptop") }];
      const offer = yield* inquiry(SecondSteps.proposePasskey(person));
      assert.deepStrictEqual(offer.excludeCredentials, laptop);
      assert.deepStrictEqual(offer.user, { id: Base64Url.encode(person.id), name: ada, displayName: "Ada Lovelace" });
      const besides = yield* requested();
      assert.deepStrictEqual(besides.allowCredentials, laptop);
      assert.strictEqual(besides.userVerification, "preferred");
      const instead = yield* Entrance.requestPasskey("customer").pipe(fromHere);
      assert.deepStrictEqual(instead.allowCredentials, []);
      assert.strictEqual(instead.userVerification, "required");
    }),
  );

  test.effect("takes a passkey with all that a browser writes of it", () =>
    Effect.gen(function* () {
      const person = yield* register();
      const device = Device.make("laptop");
      const offer = yield* inquiry(SecondSteps.proposePasskey(person));
      const created = yield* Schema.encodeEffect(PasskeyCreated)(device.create(offer)).pipe(
        Effect.map((passkey) => written(passkey, { transports: ["internal"], attestationObject: "AA" })),
        Effect.flatMap(Schema.decodeUnknownEffect(PasskeyCreated)),
      );
      assert.lengthOf(yield* operation(SecondSteps.addPasskey(person, { name: "Laptop", created })), 10);
      const proof = yield* Schema.encodeEffect(PasskeyProof)(device.show(yield* requested())).pipe(
        Effect.map((passkey) => written(passkey, { userHandle: "AA" })),
        Effect.flatMap(Schema.decodeUnknownEffect(PasskeyProof)),
      );
      assert.strictEqual(yield* withPasskey(proof), "done");
    }),
  );

  test.effect("is not taken away by a link, which shows nothing of an address then until they are in", () =>
    Effect.gen(function* () {
      const person = yield* register();
      const device = Device.make("laptop");
      yield* adding(person, device);
      // Staff may have mistyped it, and then somebody else reads the mails there.
      const next = Email.make("countess@example.com");
      yield* operation(Credentials.moveUser(person.id, next));
      const chosen = Redacted.make("another horse battery");
      yield* operation(Credentials.sendReset(person));
      const { answer: step, token } = yield* World.resetPassword(yield* World.lastLink, chosen).pipe(fromHere);
      assert.strictEqual(step._tag, "SecondStep");
      const isProven = Effect.map(Logins.byPerson(person), ({ verifiedAt }) => verifiedAt !== null);
      assert.isFalse(yield* isProven);
      const proof = device.show(yield* requested({ email: next, password: chosen }));
      assert.strictEqual(yield* answer(showing({ passkey: proof }, { email: next, password: chosen })), "done");
      assert.isFalse(yield* isProven);
      // Whoever goes on after the link reads the mails and has the device.
      const asked = yield* Entrance.requestSecondPasskey("customer", token).pipe(fromHere);
      yield* Entrance.showSecondStep("customer", token, { passkey: device.show(asked) }).pipe(fromHere);
      assert.isTrue(yield* isProven);
    }),
  );

  test.effect("does without the password only where the device knows who holds it", () =>
    Effect.gen(function* () {
      const person = yield* register();
      const simple = Device.make("simple", { verifies: false });
      yield* adding(person, simple);
      const request = yield* Entrance.requestPasskey("customer").pipe(fromHere);
      assert.strictEqual(yield* answer(alone(simple.show(request))), "passkey_alone");
      assert.strictEqual(yield* withPasskey(simple.show(yield* requested())), "done");
    }),
  );

  test.effect("refuses what was made for another place, purpose, person or time", () =>
    Effect.gen(function* () {
      const person = yield* register();
      const device = Device.make("laptop");
      const refused = (changes: object) => answer(adding(person, device, changes));
      assert.strictEqual(yield* refused({ origin: "https://my.example.evil.com" }), "passkey_refused");
      assert.strictEqual(yield* refused({ type: "webauthn.get" }), "passkey_refused");
      assert.strictEqual(yield* refused({ crossOrigin: true }), "passkey_refused");
      yield* adding(person, device);
      // Nobody else can have it too.
      const charles = Email.make("charles@example.com");
      const stranger = yield* register(charles);
      assert.strictEqual(yield* answer(adding(stranger, device)), "passkeys_credential_taken");
      const own = Device.make("other laptop");
      yield* adding(stranger, own);

      const answering = (request: PasskeyRequest, changes: object = {}) => withPasskey(device.show(request, changes));
      assert.strictEqual(yield* answering(yield* requested(), { origin: "https://evil.com" }), "passkey_refused");
      assert.strictEqual(yield* answering({ ...(yield* requested()), rpId: "evil.com" }), "passkey_refused");
      // What was asked of somebody else, of whoever comes along, or for a new passkey.
      assert.strictEqual(yield* answering(yield* requested({ email: charles })), "passkey_refused");
      const anyone = yield* Entrance.requestPasskey("customer").pipe(fromHere);
      assert.strictEqual(yield* answering(anyone), "passkey_refused");
      const offer = yield* inquiry(SecondSteps.proposePasskey(person));
      assert.strictEqual(yield* answering({ ...anyone, challenge: offer.challenge }), "passkey_refused");
      assert.strictEqual(
        yield* answering({ ...anyone, challenge: Base64Url.encode(new Uint8Array(60)) }),
        "passkey_refused",
      );
      // The passkey of one person does not help who knows the password of another.
      assert.strictEqual(yield* withPasskey(own.show(yield* requested())), "passkey_refused");

      yield* TestClock.adjust("15 minutes");
      const late = yield* requested();
      yield* TestClock.adjust("6 minutes");
      assert.strictEqual(yield* answering(late), "passkey_refused");
      assert.strictEqual(yield* answering(yield* requested()), "done");
    }),
  );

  test.effect("keeps staff and customers apart", () =>
    Effect.gen(function* () {
      const admin = yield* install;
      const device = Device.make("key");
      yield* adding(admin, device);
      const forCustomers = yield* Entrance.requestPasskey("customer").pipe(fromHere);
      assert.strictEqual(yield* answer(alone(device.show(forCustomers))), "passkey_refused");
      const forStaff = yield* Entrance.requestPasskey("staff").pipe(fromHere);
      const proof = device.show(forStaff);
      assert.strictEqual(yield* answer(alone(proof)), "passkey_refused");
      const token = yield* alone(proof, "staff");
      assert.isTrue(Option.isSome(yield* Sessions.staffOf(token, "")));
    }),
  );

  test.effect("notices that somebody has a copy of a device", () =>
    Effect.gen(function* () {
      const person = yield* register();
      const device = Device.make("key", { counts: true });
      yield* adding(person, device);
      assert.strictEqual(yield* withPasskey(device.show(yield* requested())), "done");
      device.recount(0);
      assert.strictEqual(yield* withPasskey(device.show(yield* requested())), "passkey_refused");
      device.recount(9);
      assert.strictEqual(yield* withPasskey(device.show(yield* requested())), "done");
    }),
  );

  test.effect("forgets a passkey that was removed, but not that of somebody else", () =>
    Effect.gen(function* () {
      const person = yield* register();
      const stranger = yield* register(Email.make("charles@example.com"));
      const device = Device.make("laptop");
      yield* adding(person, device);
      const { id } = yield* passkeyOf(person);
      assert.strictEqual(yield* answer(operation(SecondSteps.removePasskey(stranger, id))), "NotFound");
      const proof = device.show(yield* requested());
      yield* operation(SecondSteps.removePasskey(person, id));
      assert.strictEqual(yield* withPasskey(proof), "done");
      const request = yield* Entrance.requestPasskey("customer").pipe(fromHere);
      assert.strictEqual(yield* answer(alone(device.show(request))), "passkey_refused");
      assert.deepStrictEqual(yield* told, ["passkey_added", "passkey_removed"]);
    }),
  );

  test.effect("is what someone shows again who has set it up, and the password is not enough then", () =>
    Effect.gen(function* () {
      const person = yield* register();
      const token = yield* World.entered("customer", { email: ada, password }).pipe(fromHere);
      const confirm = (shown: Confirmation = {}) =>
        Entrance.confirm(token, shown).pipe(
          fromHere,
          Effect.match({
            onFailure: (error) => (Schema.is(Refused)(error) ? error.rule : error._tag),
            onSuccess: Struct.get("_tag"),
          }),
        );
      assert.strictEqual(yield* confirm(), "Confirmed");
      yield* TestClock.adjust("11 minutes");
      assert.strictEqual(yield* confirm(), "Password");
      const { secret } = yield* withAuthenticator(person);
      assert.strictEqual(yield* confirm({ password }), "SecondStep");
      assert.strictEqual(yield* confirm({ code: Redacted.make("000000") }), "totp_wrong");
      yield* TestClock.adjust("1 minute");
      assert.strictEqual(yield* confirm({ code: yield* code(secret) }), "Confirmed");

      const device = Device.make("laptop");
      yield* adding(person, device);
      yield* TestClock.adjust("11 minutes");
      const asked = yield* Entrance.confirm(token, {}).pipe(fromHere);
      assert(asked._tag === "SecondStep" && asked.passkey !== null);
      assert.strictEqual(yield* confirm({ passkey: device.show(asked.passkey) }), "Confirmed");
      assert.isTrue(yield* Sessions.isConfirmed(token));
    }),
  );

  test.effect("comes before everything else where it is demanded", () =>
    Effect.gen(function* () {
      const admin = yield* install;
      const person = yield* register();
      const ownToken = yield* World.entered("customer", { email: ada, password }).pipe(fromHere);
      const staffToken = yield* World.entered("staff", { email: root, password }).pipe(fromHere);
      const needs = Effect.gen(function* () {
        const user = yield* Sessions.userOf(ownToken);
        const staff = yield* Sessions.staffOf(staffToken, "");
        return {
          customer: Option.exists(user, ({ needsSecondStep }) => needsSecondStep),
          isInAccount: Option.isSome(yield* Sessions.customerOf(ownToken, "")),
          staff: Option.exists(staff, ({ needsSecondStep }) => needsSecondStep),
        };
      });
      assert.deepStrictEqual(yield* needs, { customer: false, isInAccount: true, staff: false });
      yield* World.setRules({ customerSecondStep: true, staffSecondStep: true });
      assert.deepStrictEqual(yield* needs, { customer: true, isInAccount: false, staff: true });
      // Programs have nothing to show.
      const { key } = yield* operation(
        Staff.addKey(admin.id, { description: "Script", permissions: ["all"], networks: [], days: null }),
      );
      World.isWith((yield* Staff.ofKey(key, "192.0.2.9")).session, { needsSecondStep: false });

      yield* withAuthenticator(person);
      const device = Device.make("key");
      yield* adding(admin, device);
      assert.deepStrictEqual(yield* needs, { customer: false, isInAccount: true, staff: false });
      const { id } = yield* passkeyOf(admin);
      assert.strictEqual(yield* answer(operation(SecondSteps.removePasskey(admin, id))), "second_step_demanded");
      assert.strictEqual(yield* answer(operation(SecondSteps.disableTotp(person))), "second_step_demanded");
      // Another one may take its place.
      yield* adding(person, Device.make("phone"));
      assert.strictEqual(yield* answer(operation(SecondSteps.disableTotp(person))), "done");
    }),
  );

  test.effect("can be removed by staff for who has lost everything", () =>
    Effect.gen(function* () {
      const person = yield* register();
      yield* withAuthenticator(person);
      yield* adding(person, Device.make("phone"));
      yield* operation(SecondSteps.removeAll(person));
      assert.strictEqual(yield* answer(signIn()), "done");
      World.isWith(yield* inquiry(Credentials.view(person)), { totpSince: null, passkeys: [], codesLeft: 0 });
      assert.deepStrictEqual(yield* told, ["authenticator_added", "passkey_added", "second_steps_removed"]);
    }),
  );
});
