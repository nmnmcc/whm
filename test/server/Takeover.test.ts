import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Option, Redacted, Ref, Schema, String } from "effect";
import { TestClock } from "effect/testing";

import type { ContactInput } from "#domain/Accounts";
import { CalendarDate } from "#domain/CalendarDate";
import { allRights } from "#domain/ContactRights";
import type { CodeRequest } from "#domain/Credentials";
import { Refused } from "#domain/Errors";
import type { CustomerId, UserId } from "#domain/Ids";
import type { Person } from "#domain/Person";
import { Email, Slug } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Actor } from "#server/Actor";
import * as Applications from "#server/Applications";
import * as Contacts from "#server/Contacts";
import * as Credentials from "#server/Credentials";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Entrance from "#server/Entrance";
import * as EntryLinks from "#server/EntryLinks";
import * as Handovers from "#server/Handovers";
import * as Identities from "#server/Identities";
import * as Logins from "#server/Logins";
import { inquiry, known, operation } from "#server/Operation";
import * as PhonePins from "#server/PhonePins";
import { Postman } from "#server/Postman";
import * as SecondSteps from "#server/SecondSteps";
import { Passwords } from "#server/security/Passwords";
import * as Totp from "#server/security/Totp";
import * as Sessions from "#server/Sessions";
import * as SignIns from "#server/SignIns";

import * as Desk from "../support/desk.ts";
import * as Device from "../support/device.ts";
import * as Post from "../support/mail.ts";
import { overtaken } from "../support/overtaken.ts";
import * as World from "../support/world.ts";

const ada = Email.make("ada@example.com");
const mallory = Email.make("mallory@example.net");
const password = Redacted.make("correct horse battery");
const other = Redacted.make("staple battery horse");

const home = "198.51.100.7";
const afar = "203.0.113.66";
const at = (ip: string) => Effect.provideService(Actor, { _tag: "Guest", ip } as const);

/** Why something was refused, or else that it was not. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

/** Somebody signs up with an address that is not theirs, or not shown to be. */
const signUp = (email: Email) => World.comeUnproven({ email, password }).pipe(at(afar));

/** Whose account a session is in, if it still is one. */
const accountOf = (token: Redacted.Redacted) =>
  Effect.map(Sessions.customerOf(token, ""), Option.match({ onNone: () => null, onSome: ({ id }) => id }));

const requestCode = (email: Email, purpose: CodeRequest["purpose"] = "sign_in") =>
  Entrance.requestCode({ email, purpose });
const enterWithCode = (email: Email) =>
  Effect.gen(function* () {
    const token = yield* requestCode(email);
    return yield* Entrance.enterCode(token, yield* World.lastCode);
  }).pipe(at(home));

/** Acts in an account as the one who owns it. */
const asOwner = <A, E, R>(customerId: CustomerId, id: UserId, effect: Effect.Effect<A, E, R>) =>
  World.onAccount(customerId, effect).pipe(
    Effect.provideService(Actor, { _tag: "User", id, contactId: null, ip: afar }),
  );

const contact: ContactInput = {
  name: "Mallory",
  company: "",
  email: mallory,
  phone: null,
  address: null,
  taxId: "",
  language: "en",
  rights: allRights,
  copies: [],
};

const loginOf = (person: Person) => inquiry(Logins.byPerson(person));
const isProven = (person: Person) => Effect.map(loginOf(person), ({ verifiedAt }) => verifiedAt !== null);

layer(World.layer, { buildPerTest: true })("Whoever signs up with the address of somebody else", (test) => {
  test.effect("is out as soon as its owner comes with a code, though nothing was left to sign in with", () =>
    Effect.gen(function* () {
      const { person, token: stranger } = yield* signUp(ada);
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.users).set(Logins.withoutPassword).where(eq(tables.users.id, person.id)),
        ),
      );
      const { answer, token } = yield* enterWithCode(ada);
      assert.strictEqual(answer._tag, "Entered");
      assert.isNotNull(yield* accountOf(token));
      assert.isNull(yield* accountOf(stranger));
      assert.isTrue(yield* isProven(person));
    }),
  );

  test.effect("can set up no way in for themselves or others, nor have the mails go elsewhere", () =>
    Effect.gen(function* () {
      yield* World.setRules({ phonePin: true });
      const { person, token } = yield* signUp(ada);
      const { id } = person;
      const customerId = yield* Effect.fromNullishOr(yield* accountOf(token));
      const own = <A, E, R>(effect: Effect.Effect<A, E, R>) => asOwner(customerId, id, effect);
      const contactId = yield* World.onAccount(customerId, Contacts.add(contact));
      const secret = yield* Totp.makeSecret;
      const code = Redacted.make(yield* Totp.code(secret));
      const refused = [
        yield* outcome(inquiry(SecondSteps.proposePasskey(person))),
        yield* outcome(inquiry(SecondSteps.proposeTotp(person))),
        yield* outcome(operation(SecondSteps.enableTotp(person, { secret, code }))),
        yield* outcome(Identities.setOutToConnect(id, Slug.make("example"))),
        // Whoever had nothing left to sign in with would look like somebody who has never come.
        yield* outcome(operation(Identities.disconnect(id, Slug.make("example")))),
        yield* outcome(operation(Applications.allow("", id))),
        yield* outcome(operation(PhonePins.renew(id))),
        yield* outcome(own(Contacts.add(contact))),
        yield* outcome(own(Contacts.editAll(contactId, contact))),
        yield* outcome(own(Contacts.inviteAgain(contactId))),
        yield* outcome(own(Handovers.offer({ contactId, role: "everything", until: CalendarDate.make("2026-01-01") }))),
        yield* outcome(own(Accounts.moveTo(mallory))),
      ];
      assert.deepStrictEqual(refused, Array.replicate("email_not_verified", refused.length));

      // Once it was shown that they read the mails there, all of it is theirs to do.
      yield* operation(Credentials.prove(person, ada, token));
      assert.strictEqual(yield* outcome(own(Accounts.moveTo(mallory))), "done");
      assert.strictEqual(yield* outcome(operation(PhonePins.renew(id))), "done");
    }),
  );

  test.effect("is too late with what was on its way when the owner came", () =>
    Effect.gen(function* () {
      const { person, token } = yield* signUp(ada);
      yield* enterWithCode(ada);
      const late = Effect.provideService(Logins.OwnSession, token);
      const offer = yield* inquiry(SecondSteps.proposePasskey(person));
      const created = Device.make("mallory").create(offer);
      const adding = operation(SecondSteps.addPasskey(person, { name: "M", created })).pipe(late);
      assert.strictEqual(yield* outcome(adding), "sign_in_expired");
      const customerId = yield* Effect.fromNullishOr(
        (yield* Database.use(({ read }) => read.query.customers.findFirst({ where: { ownerId: person.id } })))?.id,
      );
      const inviting = asOwner(customerId, person.id, Contacts.add(contact)).pipe(late);
      assert.strictEqual(yield* outcome(inviting), "sign_in_expired");
    }),
  );

  test.effect("cannot choose a password while the owner comes", () =>
    Effect.gen(function* () {
      const { person, token } = yield* signUp(ada);
      const passwords = yield* Passwords;
      const context = yield* Effect.context<Effect.Services<ReturnType<typeof enterWithCode>>>();
      // It takes long to hash one, on purpose.
      const meanwhile = enterWithCode(ada).pipe(Effect.orDie, Effect.provideContext(context));
      const slow = Passwords.of({ ...passwords, hash: (text) => Effect.andThen(meanwhile, passwords.hash(text)) });
      const changing = Credentials.changePassword(person, other, token).pipe(
        Effect.provideService(Passwords, slow),
        Effect.provideService(Logins.OwnSession, token),
        at(afar),
      );
      assert.strictEqual(yield* outcome(changing), "sign_in_expired");
      assert.isNull((yield* loginOf(person)).passwordHash);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A code or a link from a mail", (test) => {
  test.effect("shows nothing of an address that came while it was entered", () =>
    Effect.gen(function* () {
      const departmentId = yield* Desk.addDepartment("Support");
      yield* Desk.openAsGuest(departmentId, { email: ada, message: "A question" }).pipe(at(home));
      const { person, token: session } = yield* signUp(mallory);
      const customerId = yield* Effect.fromNullishOr(yield* accountOf(session));
      const begun = yield* requestCode(mallory, "password").pipe(at(afar));
      const code = yield* World.lastCode;

      const entering = outcome(Entrance.enterCode(begun, code).pipe(at(afar)));
      const entered = yield* overtaken(person, Credentials.moveUser(person.id, ada), entering);
      assert.strictEqual(entered, "sign_in_expired");
      assert.isFalse(yield* isProven(person));
      const theirs = yield* Database.use(({ read }) =>
        read.$count(tables.tickets, eq(tables.tickets.customerId, customerId)),
      );
      assert.strictEqual(theirs, 0);
    }),
  );

  test.effect("is void once somebody signs in with another address, or has changed the password", () =>
    Effect.gen(function* () {
      const { person, token: here } = yield* World.signUp({ email: ada, password }).pipe(at(home));
      const begun = yield* requestCode(ada).pipe(at(afar));
      const code = yield* World.lastCode;
      yield* Credentials.changePassword(person, other, here).pipe(at(home));
      assert.strictEqual(yield* outcome(Entrance.enterCode(begun, code).pipe(at(afar))), "sign_in_expired");

      const next = yield* requestCode(ada).pipe(at(afar));
      const second = yield* World.lastCode;
      yield* operation(Sessions.endOthers(person, here)).pipe(at(home));
      assert.strictEqual(yield* outcome(Entrance.enterCode(next, second).pipe(at(afar))), "sign_in_expired");

      const last = yield* requestCode(ada).pipe(at(afar));
      const third = yield* World.lastCode;
      yield* operation(Credentials.moveUser(person.id, mallory));
      assert.strictEqual(yield* outcome(Entrance.enterCode(last, third).pipe(at(afar))), "sign_in_expired");
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("What lets somebody in", (test) => {
  test.effect("goes to the address for which it is, and not to where the person reads mails by now", () =>
    Effect.gen(function* () {
      const { person } = yield* signUp(ada);
      const begun = yield* requestCode(ada).pipe(at(afar));
      yield* operation(Credentials.sendReset(person)).pipe(at(afar));
      const { waiting } = yield* World.Outside;
      const ordered = Array.flatMap(yield* Ref.get(waiting), ({ job }) =>
        job._tag === "Mail" && (job.message._tag === "SignInCode" || job.message._tag === "ResetPassword") ? [job] : [],
      );
      const { code } = yield* known(
        Effect.succeed(Array.flatMap(ordered, ({ message }) => (message._tag === "SignInCode" ? [message] : []))[0]),
      );
      yield* operation(Credentials.moveUser(person.id, mallory));
      yield* Post.clear;
      yield* Effect.forEach(ordered, (job) => Postman.use((postman) => postman.deliver(job)));
      assert.deepStrictEqual(
        Array.map(yield* Post.letters, ({ recipient }) => recipient),
        [ada, ada],
      );

      // Somebody else has the address by then, and does not let them in.
      yield* World.comeUnproven({ email: ada, password }).pipe(at(home));
      assert.strictEqual(yield* outcome(Entrance.enterCode(begun, code).pipe(at(afar))), "sign_in_expired");
    }),
  );
});

/** Looks at passwords as slowly as somebody else needs to do something. */
const slowly = <E, R>(meanwhile: Effect.Effect<unknown, E, R>) =>
  Effect.gen(function* () {
    const passwords = yield* Passwords;
    const context = yield* Effect.context<R>();
    const verify: typeof passwords.verify = (...typed) =>
      Effect.andThen(meanwhile.pipe(Effect.orDie, Effect.provideContext(context)), passwords.verify(...typed));
    return Passwords.of({ ...passwords, verify });
  });

layer(World.layer, { buildPerTest: true })("Whoever comes in while somebody changes how they sign in", (test) => {
  test.effect("with the password shows the second step that was set up since", () =>
    Effect.gen(function* () {
      const { person } = yield* World.signUp({ email: ada, password }).pipe(at(home));
      const { secret } = yield* inquiry(SecondSteps.proposeTotp(person));
      const code = Redacted.make(yield* Totp.code(secret));
      const slow = yield* slowly(operation(SecondSteps.enableTotp(person, { secret, code })));
      const signingIn = Entrance.signIn("customer", { email: ada, password }).pipe(at(afar));
      const { answer } = yield* signingIn.pipe(Effect.provideService(Passwords, slow));
      assert.strictEqual(answer._tag, "SecondStep");
    }),
  );

  test.effect("with the password shows nothing with that from before, in a session neither", () =>
    Effect.gen(function* () {
      const { person, token } = yield* World.signUp({ email: ada, password }).pipe(at(home));
      yield* TestClock.adjust("1 hour");
      const passwordHash = yield* (yield* Passwords).hash(other);
      const slow = yield* slowly(
        operation(Effect.flatMap(Logins.hold(person), (login) => Logins.change(login, { passwordHash }))),
      );
      const confirming = Entrance.confirm(token, { password }).pipe(at(home));
      assert.strictEqual(yield* outcome(confirming.pipe(Effect.provideService(Passwords, slow))), "password_wrong");
      assert.isFalse(yield* Sessions.isConfirmed(token));
    }),
  );

  test.effect("with a passkey or a link that is taken away just then stays out", () =>
    Effect.gen(function* () {
      const { person } = yield* World.signUp({ email: ada, password }).pipe(at(home));
      const device = Device.make("laptop");
      const created = device.create(yield* inquiry(SecondSteps.proposePasskey(person)));
      yield* operation(SecondSteps.addPasskey(person, { name: "Laptop", created }));
      const proof = device.show(yield* Entrance.requestPasskey("customer").pipe(at(afar)));
      const withPasskey = outcome(Entrance.signInWithPasskey("customer", proof).pipe(at(afar)));
      assert.strictEqual(yield* overtaken(person, SecondSteps.removeAll(person), withPasskey), "passkey_refused");

      yield* World.setRules({ entryLinks: true });
      const customer = yield* known(
        Database.use(({ read }) => read.query.customers.findFirst({ where: { ownerId: person.id } })),
      );
      const { url } = yield* World.onAccount(customer.id, EntryLinks.make({}));
      const token = Redacted.make(String.replace(/^.*\//, "")(new URL(Redacted.value(url)).pathname));
      const withLink = outcome(operation(EntryLinks.follow(token)).pipe(at(afar)));
      assert.strictEqual(yield* overtaken(person, SignIns.voidLinks(person), withLink), "link_expired");
    }),
  );
});
