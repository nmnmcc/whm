import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Redacted, Schema } from "effect";
import { TestClock } from "effect/testing";

import { Refused } from "#domain/Errors";
import type { UserId } from "#domain/Ids";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Credentials from "#server/Credentials";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Entrance from "#server/Entrance";
import * as Logins from "#server/Logins";
import { inquiry, operation } from "#server/Operation";
import * as PhonePins from "#server/PhonePins";
import * as SecondSteps from "#server/SecondSteps";
import * as Totp from "#server/security/Totp";
import * as Sessions from "#server/Sessions";

import * as World from "../support/world.ts";

const ada = Email.make("ada@example.com");
const next = Email.make("countess@example.com");
const elsewhere = Email.make("mallory@example.net");
const password = Redacted.make("correct horse battery");
const other = Redacted.make("staple battery horse");
const here = Effect.provideService(Actor, { _tag: "Guest", ip: "198.51.100.7" } as const);

/** Why something was refused, or else that it was not. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

/** Follows the link from a mail, in a browser in which nobody else is signed in. */
const verify = (id: UserId, token: Redacted.Redacted) =>
  operation(Credentials.verifyEmail(id, Redacted.make(""), token));

/** Ada, who has shown that her address is hers, and is signed in somewhere. */
const register = Effect.map(
  World.signUp({ email: ada, password }).pipe(here),
  ({ person: { id }, token: session }) => ({ id, session }),
);

const login = (id: UserId) => inquiry(Logins.byPerson({ _tag: "User", id }));
const addressOf = (id: UserId) => Effect.map(login(id), ({ email }) => email);

/** Moves somebody to an address, as whoever has a session and reads the mails there. Answers the link to take it back. */
const move = Effect.fnUntraced(function* (id: UserId, to: Email) {
  yield* Credentials.changeEmail(id, to);
  yield* verify(id, yield* World.lastLink);
  return yield* World.lastLink;
});

const signIn = (email: Email, chosen = password) => outcome(World.entered("customer", { email, password: chosen }));

const restore = (token: Redacted.Redacted) => Entrance.restoreEmail(token).pipe(here);

const addPasskey = (userId: UserId, name: string) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const credential = new TextEncoder().encode(name);
      const createdAt = yield* DateTime.now;
      yield* writer.insert(tables.passkeys).values({
        userId,
        name,
        credential,
        publicKey: credential,
        algorithm: -7,
        isVerified: true,
        counter: 0,
        createdAt,
      });
    }),
  );

layer(World.layer, { buildPerTest: true })("Another address to sign in with", (test) => {
  test.effect("counts only once whoever is signed in has followed the link that went there", () =>
    Effect.gen(function* () {
      const { id } = yield* register;
      const stranger = yield* World.addCustomer("Grace Hopper", { email: elsewhere });
      yield* Credentials.changeEmail(id, next);
      const link = yield* World.lastLink;
      assert.strictEqual(yield* addressOf(id), ada);
      assert.strictEqual(yield* signIn(ada), "done");

      // Somebody may have mistyped the address of a stranger, who follows the link.
      const { id: grace } = yield* World.ownerOf(stranger.id);
      assert.isNull(yield* inquiry(Credentials.verificationLink(grace, link)));
      assert.strictEqual(yield* outcome(verify(grace, link)), "link_expired");
      World.isWith((yield* inquiry(Credentials.verificationLink(id, link))) ?? undefined, {
        from: ada,
        to: next,
        accounts: [ada],
      });
      yield* verify(id, link);
      assert.strictEqual(yield* addressOf(id), next);
      assert.strictEqual(yield* signIn(ada), "credentials_wrong");
      assert.strictEqual(yield* signIn(next), "done");
      // The mails about the account go on to where they went.
      const { read } = yield* Database;
      assert.strictEqual((yield* read.query.customers.findFirst({ where: { ownerId: id } }))?.email, ada);
      assert.strictEqual(yield* outcome(verify(id, link)), "link_expired");
    }),
  );

  test.effect("is asked for with one link at a time, for a day, and not without end", () =>
    Effect.gen(function* () {
      const { id } = yield* register;
      yield* Credentials.changeEmail(id, elsewhere);
      const first = yield* World.lastLink;
      yield* Credentials.changeEmail(id, next);
      const second = yield* World.lastLink;
      assert.strictEqual(yield* outcome(verify(id, first)), "link_expired");
      yield* TestClock.adjust("25 hours");
      assert.strictEqual(yield* outcome(verify(id, second)), "link_expired");
      const tries = yield* Effect.replicateEffect(outcome(Credentials.changeEmail(id, next)), 6);
      assert.deepStrictEqual(tries, [...Array.replicate("done", 5), "TooMany"]);
    }),
  );

  test.effect("is not said to be that of somebody else before it is shown to be theirs", () =>
    Effect.gen(function* () {
      const { id } = yield* register;
      yield* World.addCustomer("Grace Hopper", { email: elsewhere });
      assert.strictEqual(yield* outcome(Credentials.changeEmail(id, elsewhere)), "done");
      const link = yield* World.lastLink;
      assert.strictEqual(yield* outcome(verify(id, link)), "users_email_taken");
      assert.strictEqual(yield* addressOf(id), ada);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A change of an address", (test) => {
  test.effect("is taken back with the link that went to the one before, which leads to a new password", () =>
    Effect.gen(function* () {
      const { id, session } = yield* register;
      const link = yield* move(id, elsewhere);
      World.isWith((yield* inquiry(Credentials.returnLink(link))) ?? undefined, { email: ada, current: elsewhere });
      const token = yield* restore(link);
      assert.strictEqual(yield* addressOf(id), ada);
      assert.isTrue(Option.isNone(yield* Sessions.customerOf(session, "")));
      // Whoever made the change may know the password.
      assert.strictEqual(yield* signIn(ada), "credentials_wrong");
      World.isWith(yield* inquiry(Entrance.begun("customer", token)), { _tag: "NewPassword", email: ada });
      yield* Entrance.resetPassword({ token: null, key: { password: other }, endsOthers: false }, token).pipe(here);
      assert.strictEqual(yield* signIn(ada, other), "done");
      assert.strictEqual(yield* outcome(restore(link)), "link_expired");
      // The other address learns of it, and gets no link.
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("EmailChanged"), 1);
      assert.strictEqual(yield* World.mailsOf("EmailReplaced"), 1);
    }),
  );

  test.effect("cannot be taken back after seven days", () =>
    Effect.gen(function* () {
      const { id } = yield* register;
      const link = yield* move(id, next);
      yield* TestClock.adjust("7 days");
      assert.isNull(yield* inquiry(Credentials.returnLink(link)));
      assert.strictEqual(yield* outcome(restore(link)), "link_expired");
      assert.strictEqual(yield* addressOf(id), next);
    }),
  );

  test.effect("takes with it what lets people in and was added since, and nothing from before", () =>
    Effect.gen(function* () {
      const { id } = yield* register;
      const person = { _tag: "User", id } as const;
      yield* World.setRules({ phonePin: true });
      yield* addPasskey(id, "Laptop");
      yield* operation(PhonePins.renew(id));
      yield* TestClock.adjust("1 minute");
      const link = yield* move(id, elsewhere);
      yield* TestClock.adjust("1 hour");
      yield* addPasskey(id, "Of somebody else");
      const { secret } = yield* inquiry(SecondSteps.proposeTotp(person));
      const code = Redacted.make(yield* Totp.code(secret));
      yield* operation(SecondSteps.enableTotp(person, { secret, code }));
      const token = yield* restore(link);

      const { passkeys, totpSince } = yield* inquiry(Credentials.view(person));
      assert.deepStrictEqual(
        Array.map(passkeys, ({ name }) => name),
        ["Laptop"],
      );
      assert.isNull(totpSince);
      assert.isTrue(Option.isNone(yield* inquiry(PhonePins.of(id))));
      // The mailbox alone gets nobody past the second step that was there before.
      const { answer } = yield* Entrance.resetPassword(
        { token: null, key: { password: other }, endsOthers: false },
        token,
      ).pipe(here);
      assert.strictEqual(answer._tag, "SecondStep");
    }),
  );

  test.effect("leaves the first address the last word, however often it was changed", () =>
    Effect.gen(function* () {
      const { id } = yield* register;
      const first = yield* move(id, next);
      yield* TestClock.adjust("1 hour");
      const second = yield* move(id, elsewhere);
      yield* restore(first);
      assert.strictEqual(yield* addressOf(id), ada);
      assert.strictEqual(yield* outcome(restore(second)), "link_expired");
    }),
  );

  test.effect("is taken back although whoever made it has since ordered with the address before", () =>
    Effect.gen(function* () {
      const { id } = yield* register;
      const link = yield* move(id, elsewhere);
      // Whoever has the session orders as somebody new with the address that the other can still go back to.
      assert.strictEqual(
        yield* outcome(World.comeUnproven({ email: ada, password: other }).pipe(here)),
        "users_email_taken",
      );
      yield* restore(link);
      assert.strictEqual(yield* addressOf(id), ada);
    }),
  );

  test.effect("gives no way in to an address that was never shown to be theirs, nor after staff have changed it", () =>
    Effect.gen(function* () {
      const { id } = yield* register;
      const forget = Writer.use((writer) =>
        writer.update(tables.users).set({ verifiedAt: null }).where(eq(tables.users.id, id)),
      );
      yield* operation(forget);
      yield* Credentials.changeEmail(id, next);
      yield* verify(id, yield* World.lastLink);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("EmailReplaced"), 0);
      assert.strictEqual(yield* World.mailsOf("EmailChanged"), 1);

      // Somebody else reads the mails at the address of now, which is why staff were asked for another one.
      const link = yield* move(id, elsewhere);
      yield* operation(Credentials.moveUser(id, ada));
      assert.strictEqual(yield* outcome(restore(link)), "link_expired");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("EmailChanged"), 2);
    }),
  );
});
