import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Redacted, Ref, Schema, String } from "effect";
import { TestClock } from "effect/testing";

import type { SecondStep } from "#domain/Credentials";
import { Refused } from "#domain/Errors";
import type { AdminId, UserId } from "#domain/Ids";
import { Notice } from "#domain/Notices";
import type { Permission } from "#domain/Permission";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Credentials from "#server/Credentials";
import * as Entrance from "#server/Entrance";
import * as LettingIn from "#server/LettingIn";
import * as Logins from "#server/Logins";
import * as Notices from "#server/Notices";
import { inquiry, operation } from "#server/Operation";
import * as PhonePins from "#server/PhonePins";
import { Releases } from "#server/Releases";
import * as SecondSteps from "#server/SecondSteps";
import * as Totp from "#server/security/Totp";
import * as Sessions from "#server/Sessions";
import * as Staff from "#server/Staff";

import * as World from "../support/world.ts";

const ada = Email.make("ada@example.com");
const password = Redacted.make("correct horse battery");
const other = Redacted.make("staple battery horse");
const here = "198.51.100.7";
const away = "203.0.113.5";
const at = (ip: string) => Effect.provideService(Actor, { _tag: "Guest", ip } as const);

/** Why something was refused, or else that it was not. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

const withAuthenticator = (person: Logins.Login["person"]) =>
  Effect.gen(function* () {
    const { secret } = yield* inquiry(SecondSteps.proposeTotp(person));
    const code = Effect.map(Totp.code(secret), (digits) => Redacted.make(digits));
    yield* operation(SecondSteps.enableTotp(person, { secret, code: yield* code }));
    // Each works once.
    yield* TestClock.adjust("1 minute");
    return { shown: Effect.map(code, (digits): SecondStep => ({ code: digits })) };
  });

/** Ada with an authenticator, who is signed in with it somewhere. */
const register = Effect.gen(function* () {
  const { person } = yield* World.signUp({ email: ada, password }).pipe(at(here));
  const { shown } = yield* withAuthenticator(person);
  const device = yield* Entrance.showSecondStep("customer", yield* firstStep, yield* shown).pipe(at(here));
  yield* TestClock.adjust("1 minute");
  return { person, shown, device };
});

/** A browser in which somebody has shown the password, but not the second step. */
const firstStep = Effect.map(Entrance.signIn("customer", { email: ada, password }), ({ token }) => token);

const recovery = (token: Redacted.Redacted) => inquiry(Entrance.recovery("customer", token));

/** A browser that waits, with the number that it shows. */
const ask = Effect.gen(function* () {
  const token = yield* firstStep;
  yield* Entrance.askToBeLetIn("customer", token);
  const waiting = yield* Effect.fromNullishOr((yield* recovery(token))?.waiting);
  return { token, number: waiting.number };
}).pipe(at(away));

const askingFrom = (ip: string) =>
  Effect.flatMap(firstStep, (token) => outcome(Entrance.askToBeLetIn("customer", token))).pipe(at(ip));

const requests = (person: Logins.Login["person"], device: Redacted.Redacted) =>
  inquiry(LettingIn.listOwn(person, device));

/** Answers the browser that asked last with a number. */
const answer = (person: Logins.Login["person"], device: Redacted.Redacted, number: number | null) =>
  Effect.gen(function* () {
    const { id } = yield* Effect.fromOption(Array.head(yield* requests(person, device)));
    return yield* operation(LettingIn.answerOwn(person, device, id, number));
  });

const enter = (token: Redacted.Redacted) => Entrance.enterLetIn("customer", token).pipe(at(away));

const isIn = (token: Redacted.Redacted) => Effect.map(Sessions.customerOf(token, ""), Option.isSome);

layer(World.layer, { buildPerTest: true })("A browser that has lost the second step", (test) => {
  test.effect("is let in by another device with the number that it shows, once", () =>
    Effect.gen(function* () {
      const { device, person } = yield* register;
      const { number, token } = yield* ask;
      assert.strictEqual(yield* outcome(enter(token)), "not_let_in");
      const { ip, numbers } = yield* Effect.fromOption(Array.head(yield* requests(person, device)));
      assert.strictEqual(ip, away);
      assert.lengthOf(Array.dedupe(numbers), 3);
      assert.isTrue(Array.contains(numbers, number));

      assert.isTrue(yield* answer(person, device, number));
      World.isWith((yield* recovery(token))?.waiting ?? undefined, { isLetIn: true });
      assert.deepStrictEqual(yield* requests(person, device), []);
      // Two at once make one session of it.
      const tries = yield* Effect.all(Array.replicate(outcome(enter(token)), 2), { concurrency: 2 });
      assert.sameMembers(tries, ["done", "not_let_in"]);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("SignInChanged"), 2);
    }),
  );

  test.effect("asks only after the first step, and is nothing without it", () =>
    Effect.gen(function* () {
      yield* register;
      const nobody = Redacted.make("made up");
      assert.isNull(yield* recovery(nobody));
      assert.strictEqual(yield* outcome(Entrance.askToBeLetIn("customer", nobody).pipe(at(away))), "sign_in_expired");
      const code = yield* Entrance.requestCode({ email: ada, purpose: "sign_in" }).pipe(at(away));
      assert.isNull(yield* recovery(code));
      assert.strictEqual(yield* outcome(Entrance.askToBeLetIn("customer", code).pipe(at(away))), "sign_in_expired");
      const token = yield* firstStep.pipe(at(away));
      assert.isNull(yield* inquiry(Entrance.recovery("staff", token)));
      assert.strictEqual(yield* outcome(Entrance.askToBeLetIn("staff", token).pipe(at(away))), "sign_in_expired");
    }),
  );

  test.effect("is refused with a wrong number or none, and then needs the password again", () =>
    Effect.gen(function* () {
      const { device, person } = yield* register;
      const first = yield* ask;
      assert.isFalse(yield* answer(person, device, first.number === 10 ? 11 : 10));
      assert.isNull(yield* recovery(first.token));
      assert.strictEqual(yield* outcome(enter(first.token)), "sign_in_expired");
      assert.strictEqual(yield* outcome(answer(person, device, first.number)), "NoSuchElementError");

      const second = yield* ask;
      assert.isFalse(yield* answer(person, device, null));
      assert.strictEqual(yield* outcome(enter(second.token)), "sign_in_expired");
    }),
  );

  test.effect("shows another number when it asks again, and the older one lets nobody in", () =>
    Effect.gen(function* () {
      const { device, person } = yield* register;
      const { token } = yield* ask;
      const [older] = yield* requests(person, device);
      yield* Entrance.askToBeLetIn("customer", token).pipe(at(away));
      const all = yield* requests(person, device);
      assert.lengthOf(all, 1);
      assert.notStrictEqual(all[0]?.id, older?.id);
      const late = Effect.gen(function* () {
        const { id } = yield* Effect.fromNullishOr(older);
        return yield* operation(LettingIn.answerOwn(person, device, id, null));
      });
      assert.strictEqual(yield* outcome(late), "NotFound");
    }),
  );

  test.effect("waits for five minutes, and goes on within two", () =>
    Effect.gen(function* () {
      const { device, person } = yield* register;
      const late = yield* ask;
      yield* TestClock.adjust("5 minutes");
      assert.deepStrictEqual(yield* requests(person, device), []);
      assert.isNull((yield* recovery(late.token))?.waiting ?? null);

      const slow = yield* ask;
      yield* answer(person, device, slow.number);
      yield* TestClock.adjust("2 minutes");
      assert.strictEqual(yield* outcome(enter(slow.token)), "not_let_in");
    }),
  );

  test.effect("asks a few times an hour at most, so that nobody gives in, and no stranger uses that up", () =>
    Effect.gen(function* () {
      const { person } = yield* register;
      const often = yield* Effect.replicateEffect(askingFrom(away), 4);
      assert.deepStrictEqual(often, [...Array.replicate("done", 3), "TooMany"]);
      assert.strictEqual(yield* askingFrom(here), "done");
      yield* askingFrom("192.0.2.1");
      assert.strictEqual(yield* askingFrom("192.0.3.1"), "TooMany");
      assert.strictEqual(yield* askingFrom("192.0.3.1").pipe(World.knowing(person)), "done");
    }),
  );

  test.effect("is over once the password is changed", () =>
    Effect.gen(function* () {
      const { device, person } = yield* register;
      const { number, token } = yield* ask;
      yield* answer(person, device, number);
      yield* Credentials.changePassword(person, other, device).pipe(at(here));
      assert.strictEqual(yield* outcome(enter(token)), "sign_in_expired");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Whoever was let in without the second step", (test) => {
  test.effect("is asked for it before anything that matters, and lets nobody else in", () =>
    Effect.gen(function* () {
      const { device, person, shown } = yield* register;
      const first = yield* ask;
      yield* answer(person, device, first.number);
      const session = yield* enter(first.token);
      assert.isTrue(yield* isIn(session));
      // They are the person all the same, and choose from their accounts.
      assert.isTrue(Option.isSome(yield* Sessions.userOf(session)));
      assert.isFalse(yield* inquiry(Sessions.isConfirmed(session)));
      const confirming = Entrance.confirm(session, { password }).pipe(at(away));
      World.isWith(yield* confirming, { _tag: "SecondStep" });

      const second = yield* ask;
      assert.deepStrictEqual(yield* requests(person, session), []);
      const [request] = yield* requests(person, device);
      const { id } = yield* Effect.fromNullishOr(request);
      const byThem = operation(LettingIn.answerOwn(person, session, id, second.number));
      assert.strictEqual(yield* outcome(byThem), "NotFound");
      // Those are where they made the account, and where they showed it.
      assert.lengthOf((yield* recovery(second.token))?.devices ?? [], 2);

      // Once they have shown it, they are like everybody else.
      const step = yield* shown;
      const proof = "code" in step ? { code: step.code } : {};
      World.isWith(yield* Entrance.confirm(session, proof).pipe(at(away)), { _tag: "Confirmed" });
      assert.isTrue(yield* operation(LettingIn.answerOwn(person, session, id, second.number)));
    }),
  );

  test.effect("cannot let in anybody else", () =>
    Effect.gen(function* () {
      const { person } = yield* register;
      const stranger = yield* World.ownerOf((yield* World.addCustomer("Grace Hopper")).id);
      const { number } = yield* ask;
      const [request] = yield* inquiry(LettingIn.list(person));
      const { id } = yield* Effect.fromNullishOr(request);
      const byStranger = operation(LettingIn.answer(stranger, id, number));
      assert.strictEqual(yield* outcome(byStranger), "NotFound");
      assert.deepStrictEqual(yield* inquiry(LettingIn.list(stranger)), []);
    }),
  );
});

/** An administrator in a role of their own. */
const colleague = Effect.fnUntraced(function* (name: string, permissions: ReadonlyArray<Permission>) {
  const roleId = yield* operation(Staff.addRole({ name, permissions, leavesOut: [] }));
  const email = Email.make(`${name}@example.com`);
  const profile = { name, email, language: "en", timeZone: null, departments: [], notices: {} } as const;
  return yield* operation(Staff.add({ ...profile, roleId, disabled: false }));
});

const as = (id: AdminId) => Effect.provideService(Actor, { _tag: "Admin", id, ip: here, program: null } as const);

const asked = (token: Redacted.Redacted) => Entrance.askToBeLetIn("staff", token).pipe(at(away));
const shows = (token: Redacted.Redacted) =>
  Effect.flatMap(inquiry(Entrance.recovery("staff", token)), (found) =>
    Effect.map(Effect.fromNullishOr(found?.waiting), ({ number }) => number),
  );

/** The colleagues of whom somebody is told that they wait. */
const toldOf = (who: AdminId) =>
  inquiry(Notices.all).pipe(
    as(who),
    Effect.provideService(Releases, { newest: Effect.succeedNone }),
    Effect.map(Array.filter(Notice.guards.LettingIn)),
    Effect.map(Array.map(({ admin }) => admin)),
  );

layer(World.layer, { buildPerTest: true })("An administrator who has lost the second step", (test) => {
  const root = Email.make("root@example.com");
  const start = Effect.gen(function* () {
    const person = yield* World.installed({ name: "Root", email: root, password });
    yield* withAuthenticator(person);
    const device = yield* operation(Sessions.begin(person, ["password"]));
    const { token } = yield* Entrance.signIn("staff", { email: root, password }).pipe(at(away));
    return { id: person.id, person, device, token };
  });
  test.effect("is let in by a colleague with all of their rights, and begins anew", () =>
    Effect.gen(function* () {
      const { device, id, person, token } = yield* start;
      const boss = yield* colleague("boss", ["all"]);
      yield* operation(Sessions.begin({ _tag: "Admin", id: boss }, ["password"]));
      World.isWith((yield* inquiry(Entrance.recovery("staff", token)))?.colleagues[0], { name: "boss" });
      yield* asked(token);
      const [request] = yield* inquiry(Staff.letIns(id)).pipe(as(boss));
      World.isWith(request, { ip: away, secondSteps: 1 });
      const { id: letIn } = yield* Effect.fromNullishOr(request);
      assert.isTrue(yield* operation(Staff.letIn(id, letIn, yield* shows(token))).pipe(as(boss)));
      const session = yield* Entrance.enterLetIn("staff", token).pipe(at(away));
      assert.isTrue(Option.isSome(yield* inquiry(Sessions.holderOf(session))));
      assert.isTrue(Option.isNone(yield* inquiry(Sessions.holderOf(device))));
      assert.isFalse(Logins.isTwoStep(yield* inquiry(Logins.byPerson(person))));
    }),
  );

  test.effect("is told of to whoever may let them in, for as long as they wait", () =>
    Effect.gen(function* () {
      const { id, token } = yield* start;
      const boss = yield* colleague("boss", ["all"]);
      const clerk = yield* colleague("clerk", ["admins.change"]);
      assert.isEmpty(yield* toldOf(boss));
      yield* asked(token);
      assert.deepStrictEqual(yield* toldOf(boss), [{ id, name: "Root" }]);
      assert.isEmpty(yield* toldOf(clerk));
      yield* TestClock.adjust("10 minutes");
      assert.isEmpty(yield* toldOf(boss));
    }),
  );

  test.effect("can do without it if the same colleague takes it away, is signed out everywhere, and gets a mail", () =>
    Effect.gen(function* () {
      const { device, id, person, token } = yield* start;
      const boss = yield* colleague("boss", ["all"]);
      const clerk = yield* colleague("clerk", ["admins.change"]);
      const removed = operation(Staff.removeSecondSteps(id));
      assert.strictEqual(yield* outcome(removed.pipe(as(clerk))), "permission_not_yours");
      assert.isTrue(Logins.isTwoStep(yield* inquiry(Logins.byPerson(person))));
      yield* removed.pipe(as(boss));
      assert.isFalse(Logins.isTwoStep(yield* inquiry(Logins.byPerson(person))));
      // The device that is lost may be one that is signed in, or half in.
      assert.isTrue(Option.isNone(yield* inquiry(Sessions.holderOf(device))));
      assert.isNull(yield* inquiry(Entrance.recovery("staff", token)));
      yield* World.work;
      const { mails } = yield* World.Outside;
      const told = Array.flatMap(yield* Ref.get(mails), (message) =>
        message._tag === "SignInChanged" ? [message.change] : [],
      );
      assert.strictEqual(told.at(-1), "second_steps_removed");
    }),
  );

  test.effect("is not let in by whoever may do less, nor by themselves elsewhere", () =>
    Effect.gen(function* () {
      const { id, token } = yield* start;
      const clerk = yield* colleague("clerk", ["admins.change"]);
      yield* operation(Sessions.begin({ _tag: "Admin", id: clerk }, ["password"]));
      assert.deepStrictEqual((yield* inquiry(Entrance.recovery("staff", token)))?.colleagues, []);
      assert.deepStrictEqual((yield* inquiry(Entrance.recovery("staff", token)))?.devices, []);
      yield* asked(token);
      assert.strictEqual(yield* outcome(inquiry(Staff.letIns(id)).pipe(as(clerk))), "permission_not_yours");
      const [request] = yield* inquiry(LettingIn.list({ _tag: "Admin", id }));
      const { id: letIn } = yield* Effect.fromNullishOr(request);
      const byClerk = operation(Staff.letIn(id, letIn, yield* shows(token))).pipe(as(clerk));
      assert.strictEqual(yield* outcome(byClerk), "permission_not_yours");
      assert.strictEqual(yield* outcome(Entrance.enterLetIn("staff", token).pipe(at(away))), "not_let_in");
    }),
  );
});

/** The link of the last mail that says that the second step ends. */
const mailed = Effect.gen(function* () {
  yield* World.work;
  const { mails } = yield* World.Outside;
  const links = Array.flatMap(yield* Ref.get(mails), (message) =>
    message._tag === "SecondStepsEnding" ? [message.link] : [],
  );
  const link = yield* Effect.fromOption(Array.last(links));
  return Redacted.make(Array.lastNonEmpty(String.split(new URL(Redacted.value(link)).pathname, "/")));
});

const isTwoStep = (id: UserId) =>
  Effect.map(inquiry(Logins.byPerson({ _tag: "User", id })), (login) => Logins.isTwoStep(login));

layer(World.layer, { buildPerTest: true })("Staff who take a second step away", (test) => {
  const reason = "Lost the telephone";

  test.effect("do so a day later without the PIN, and end the sessions with it", () =>
    Effect.gen(function* () {
      const { device, person } = yield* register;
      yield* Credentials.removeSecondSteps(person, { pin: null, reason });
      yield* TestClock.adjust("23 hours");
      yield* Credentials.endDue;
      assert.isTrue(yield* isTwoStep(person.id));
      assert.isTrue(yield* isIn(device));
      yield* TestClock.adjust("1 hour");
      yield* Credentials.endDue;
      assert.isFalse(yield* isTwoStep(person.id));
      assert.isFalse(yield* isIn(device));
      // The link has nothing left to keep.
      assert.isNull(yield* inquiry(Credentials.keepLink(yield* mailed)));
      assert.strictEqual(yield* outcome(Entrance.signIn("customer", { email: ada, password }).pipe(at(here))), "done");
    }),
  );

  test.effect("do so at once with the right PIN, and not at all with a wrong one", () =>
    Effect.gen(function* () {
      const { device, person } = yield* register;
      yield* World.setRules({ phonePin: true });
      yield* operation(PhonePins.renew(person.id));
      const pin = yield* Effect.fromOption(yield* inquiry(PhonePins.of(person.id)));
      const wrong = Credentials.removeSecondSteps(person, { pin: Redacted.make("no"), reason });
      assert.strictEqual(yield* outcome(wrong), "phone_pin_wrong");
      // Whoever reads the mails can choose another password already, and would need nothing else.
      yield* operation(PhonePins.sendCode(person.id));
      const code = yield* World.lastCode;
      const withCode = Credentials.removeSecondSteps(person, { pin: code, reason });
      assert.strictEqual(yield* outcome(withCode), "phone_pin_wrong");
      assert.isNull((yield* inquiry(Logins.byPerson(person))).secondStepsEndAt);
      yield* Credentials.removeSecondSteps(person, { pin, reason });
      assert.isFalse(yield* isTwoStep(person.id));
      assert.isFalse(yield* isIn(device));
    }),
  );

  const kept = Effect.fnUntraced(function* (person: { readonly _tag: "User"; readonly id: UserId }) {
    assert.isNull((yield* inquiry(Logins.byPerson(person))).secondStepsEndAt);
    yield* TestClock.adjust("2 days");
    yield* Credentials.endDue;
    assert.isTrue(yield* isTwoStep(person.id));
  });

  test.effect("are stopped by the link in the mail, which works once", () =>
    Effect.gen(function* () {
      const { person } = yield* register;
      yield* Credentials.removeSecondSteps(person, { pin: null, reason });
      const token = yield* mailed;
      World.isWith((yield* inquiry(Credentials.keepLink(token))) ?? undefined, { email: ada });
      const keeping = operation(Credentials.keepByLink(token)).pipe(at(here));
      yield* keeping;
      assert.strictEqual(yield* outcome(keeping), "link_expired");
      // It is no way to choose a password.
      assert.isNull(yield* inquiry(Entrance.passwordLink(token)));
      yield* kept(person);
    }),
  );

  test.effect("are stopped by whoever still shows it, or is signed in", () =>
    Effect.gen(function* () {
      const { person, shown } = yield* register;
      yield* Credentials.removeSecondSteps(person, { pin: null, reason });
      yield* Entrance.showSecondStep("customer", yield* firstStep, yield* shown).pipe(at(here));
      yield* kept(person);
      yield* Credentials.removeSecondSteps(person, { pin: null, reason });
      yield* operation(SecondSteps.keep(person));
      yield* kept(person);
    }).pipe(at(here)),
  );
});
