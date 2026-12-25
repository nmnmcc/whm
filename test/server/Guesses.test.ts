import { assert, layer } from "@effect/vitest";
import { and, eq, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Number, Option, pipe, Redacted, Schema, String } from "effect";
import { TestClock } from "effect/testing";

import type { CodeRequest, SecondStep } from "#domain/Credentials";
import { passwordPolicy, Refused, TooMany } from "#domain/Errors";
import type { Person } from "#domain/Person";
import { deviceOf } from "#domain/Sessions";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import { Arrival } from "#server/Arrivals";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Entrance from "#server/Entrance";
import * as Logins from "#server/Logins";
import { inquiry, operation } from "#server/Operation";
import * as SecondSteps from "#server/SecondSteps";
import * as Totp from "#server/security/Totp";
import * as Sessions from "#server/Sessions";

import * as Desk from "../support/desk.ts";
import * as Device from "../support/device.ts";
import * as World from "../support/world.ts";

const ada = Email.make("ada@example.com");
const nobody = Email.make("nobody@example.com");
const root = Email.make("root@example.com");
const password = Redacted.make("correct horse battery");
const other = Redacted.make("staple battery horse");
const wrong = Redacted.make("a wrong password");

const here = "198.51.100.7";
const afar = "203.0.113.66";
const at = (ip: string) => Effect.provideService(Actor, { _tag: "Guest", ip } as const);

const register = () => World.signUp({ email: ada, password }).pipe(at(here));

/** Why something was refused, with how many tries are left, or else that it was not. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string =>
      Schema.is(Refused)(error)
        ? `${error.rule}${error.triesLeft === undefined ? "" : ` ${error.triesLeft}`}`
        : Schema.is(TooMany)(error) && error.policy === passwordPolicy
          ? "closed"
          : error._tag,
    onSuccess: () => "done",
  });

/** Whether what was tried was compared with the right one, and some tries are left. */
const isLookedAt = (answer: string) =>
  String.startsWith("credentials_wrong")(answer) || String.startsWith("code_wrong")(answer);

const signIn = (typed = password, email = ada) => Entrance.signIn("customer", { email, password: typed });
const request = (email = ada, purpose: CodeRequest["purpose"] = "sign_in") => Entrance.requestCode({ email, purpose });

/** Asks for a code and enters it. */
const withCode = Effect.gen(function* () {
  const token = yield* request();
  return yield* Entrance.enterCode(token, yield* World.lastCode);
});

const isIn = (token: Redacted.Redacted) => Effect.map(Sessions.customerOf(token, ""), Option.isSome);

const withAuthenticator = (person: Person) =>
  Effect.gen(function* () {
    const { secret } = yield* inquiry(SecondSteps.proposeTotp(person));
    const code = Effect.map(Totp.code(secret), (digits) => Redacted.make(digits));
    yield* operation(SecondSteps.enableTotp(person, { secret, code: yield* code }));
    // Each works once.
    yield* TestClock.adjust("1 minute");
    return { shown: Effect.map(code, (digits): SecondStep => ({ code: digits })) };
  });

/** What ten wrong ones in a row are answered. */
const tenWrong = [...Array.map(Array.range(1, 9), (used) => `credentials_wrong ${10 - used}`), "closed"];

layer(World.layer, { buildPerTest: true })("A password", (test) => {
  test.effect(
    "is closed for a network after ten wrong ones for a quarter of an hour, whether or not it is anybody’s",
    () =>
      Effect.gen(function* () {
        yield* register();
        const attack = (email: Email) =>
          Effect.gen(function* () {
            // It does not help to come from a neighbouring address each time.
            const answers = yield* Effect.forEach(Array.range(1, 10), (visitor) =>
              outcome(signIn(wrong, email).pipe(at(`203.0.113.${visitor}`))),
            );
            return [...answers, yield* outcome(signIn(password, email).pipe(at(afar)))];
          });
        assert.deepStrictEqual(yield* attack(ada), [...tenWrong, "closed"]);
        assert.deepStrictEqual(yield* attack(nobody), [...tenWrong, "closed"]);
        yield* TestClock.adjust("15 minutes");
        assert.strictEqual(yield* outcome(signIn().pipe(at(afar))), "done");
      }),
  );

  test.effect("is closed for all strangers after thirty wrong ones, wherever they come from", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      const answers = yield* Effect.forEach(Array.range(0, 255), (network) =>
        outcome(signIn(wrong).pipe(at(`2001:db8:${network.toString(16)}::1`))),
      );
      assert.lengthOf(Array.filter(answers, isLookedAt), 30 - 1);
      assert.strictEqual(yield* outcome(signIn().pipe(at(here))), "closed");
      assert.strictEqual(yield* outcome(signIn().pipe(World.knowing(person), at(here))), "done");
    }),
  );

  test.effect("is not tried more often by many at once", () =>
    Effect.gen(function* () {
      yield* register();
      const guesses = Array.replicate(outcome(signIn(wrong)), 15);
      const answers = yield* Effect.all(guesses, { concurrency: "unbounded" });
      assert.lengthOf(
        Array.filter(answers, (answer) => answer !== "closed"),
        9,
      );
    }).pipe(at(here)),
  );

  test.effect("that is closed keeps nobody from the other ways, nor from a browser that the owner has used", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      const device = Device.make("laptop");
      const offer = yield* inquiry(SecondSteps.proposePasskey(person));
      yield* operation(SecondSteps.addPasskey(person, { name: "Laptop", created: device.create(offer) }));
      yield* Effect.replicateEffect(outcome(signIn(wrong)), 10);
      assert.strictEqual(yield* outcome(signIn()), "closed");
      assert.strictEqual(yield* outcome(signIn().pipe(World.knowing(person))), "done");
      assert.strictEqual((yield* withCode).answer._tag, "SecondStep");
      const proof = device.show(yield* Entrance.requestPasskey("customer"));
      assert.isTrue(yield* isIn(yield* Entrance.signInWithPasskey("customer", proof)));
    }).pipe(at(here)),
  );

  test.effect("that is closed is told of in one mail a day", () =>
    Effect.gen(function* () {
      yield* register();
      const attack = Effect.andThen(Effect.replicateEffect(outcome(signIn(wrong)), 10), World.work);
      yield* attack;
      yield* TestClock.adjust("15 minutes");
      yield* attack;
      assert.strictEqual(yield* World.mailsOf("PasswordLocked"), 1);
      yield* TestClock.adjust("1 day");
      yield* attack;
      assert.strictEqual(yield* World.mailsOf("PasswordLocked"), 2);
    }).pipe(at(here)),
  );

  test.effect("is counted anew once somebody is in, and not before the second step", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      yield* Effect.replicateEffect(outcome(signIn(wrong)), 8);
      yield* signIn();
      assert.strictEqual(yield* outcome(signIn(wrong)), "credentials_wrong 9");
      const { shown } = yield* withAuthenticator(person);
      const { token } = yield* signIn();
      assert.strictEqual(yield* outcome(signIn(wrong)), "credentials_wrong 7");
      yield* Entrance.showSecondStep("customer", token, yield* shown);
      assert.strictEqual(yield* outcome(signIn(wrong)), "credentials_wrong 9");
    }).pipe(at(here)),
  );

  test.effect("is not guessed either by whoever has found an open session", () =>
    Effect.gen(function* () {
      const { token } = yield* register();
      yield* TestClock.adjust("11 minutes");
      const confirm = (typed: Redacted.Redacted) => outcome(Entrance.confirm(token, { password: typed }));
      const answers = yield* Effect.replicateEffect(confirm(wrong), 10);
      assert.deepStrictEqual(pipe(answers, Array.takeRight(2)), ["password_wrong 1", "closed"]);
      assert.strictEqual(yield* confirm(password), "closed");
      assert.isFalse(yield* Sessions.isConfirmed(token));
    }).pipe(at(here)),
  );

  test.effect("of staff is closed for an address and a network where whole networks are not", () =>
    Effect.gen(function* () {
      yield* World.installed({ name: "Root", email: root, password });
      yield* World.setRules({ blockStaffAfter: null });
      const asStaff = (typed: Redacted.Redacted, ip = here) =>
        outcome(Entrance.signIn("staff", { email: root, password: typed }).pipe(at(ip)));
      assert.deepStrictEqual(yield* Effect.replicateEffect(asStaff(wrong), 10), tenWrong);
      assert.strictEqual(yield* asStaff(password), "closed");
      // There is no code by mail for them, so nobody else keeps them out from afar.
      assert.strictEqual(yield* asStaff(password, "203.0.113.5"), "done");
    }),
  );

  test.effect("of staff is guessed no more often from many networks, nor if a colleague signs in meanwhile", () =>
    Effect.gen(function* () {
      const { id } = yield* World.installed({ name: "Root", email: root, password });
      const asStaff = (typed: Redacted.Redacted, ip: string, email = root) =>
        outcome(Entrance.signIn("staff", { email, password: typed }).pipe(at(ip)));
      const { passwordHash } = yield* inquiry(Logins.byPerson({ _tag: "Admin", id }));
      yield* Desk.addAdmin("Mallory", [], { passwordHash });
      const colleague = asStaff(password, afar, Email.make("mallory@staff.example"));
      const guesses = yield* Effect.replicateEffect(Effect.andThen(colleague, asStaff(wrong, afar)), 3);
      assert.deepStrictEqual(guesses, ["credentials_wrong 2", "credentials_wrong 1", "closed"]);
      // The whole network is closed then, as its count goes on whoever signs in.
      assert.strictEqual(yield* colleague, "closed");

      const elsewhere = yield* Effect.forEach(Array.range(0, 255), (network) =>
        asStaff(wrong, `2001:db8:${network.toString(16)}::1`),
      );
      assert.isAtMost(Array.filter(elsewhere, isLookedAt).length, 30);
    }),
  );

  test.effect("of staff who act for a customer is that of staff, wherever they show who they are", () =>
    Effect.gen(function* () {
      const admin = yield* World.installed({ name: "Root", email: root, password });
      const { id } = yield* World.addCustomer();
      const acting = yield* World.onAccount(id, Sessions.act(admin)).pipe(Desk.asAdmin(admin.id));
      const asStaff = outcome(Entrance.signIn("staff", { email: root, password: wrong }).pipe(at(afar)));
      yield* Effect.replicateEffect(asStaff, 3);
      const confirming = Entrance.confirm(acting, { password: wrong }).pipe(at(afar));
      assert.strictEqual(yield* outcome(confirming), "closed");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A stranger", (test) => {
  test.effect("closes no way in for the owner of an address, who comes with a new browser", () =>
    Effect.gen(function* () {
      yield* register();
      yield* Effect.replicateEffect(outcome(signIn(wrong)), 10).pipe(at(afar));
      yield* Effect.replicateEffect(outcome(request()), 10).pipe(at(afar));
      const guessing = Effect.andThen(request(), (token) =>
        Effect.replicateEffect(outcome(Entrance.enterCode(token, Redacted.make("0"))), 5),
      );
      yield* TestClock.adjust("1 day");
      yield* Effect.replicateEffect(guessing, 2).pipe(at(afar));
      const entering = Effect.gen(function* () {
        const token = yield* request();
        return yield* Entrance.enterCode(token, yield* World.lastCode);
      });
      assert.strictEqual(yield* outcome(entering).pipe(at(afar)), "TooMany");
      const ways = [yield* outcome(signIn()), yield* outcome(entering), yield* outcome(request(ada, "password"))];
      assert.deepStrictEqual(ways, ["done", "done", "done"]);
    }).pipe(at(here)),
  );

  test.effect("is not taken for the owner of an address with which they signed up first", () =>
    Effect.gen(function* () {
      const { person } = yield* World.comeUnproven({ email: ada, password }).pipe(at(afar));
      const before = [{ id: person.id, at: yield* DateTime.now }];
      const theirs = Effect.provideService(Arrival, { device: deviceOf(""), before });
      yield* TestClock.adjust("1 minute");
      const token = yield* request();
      const step = yield* Entrance.enterCode(token, yield* World.lastCode);
      yield* Entrance.resetPassword({ token: null, password: other, endsOthers: true }, step.token);
      yield* Effect.replicateEffect(outcome(signIn(wrong).pipe(theirs, at(afar))), 11);
      assert.strictEqual(yield* outcome(signIn(other).pipe(World.knowing(person))), "done");
      assert.strictEqual(yield* outcome(signIn(other)), "done");
    }).pipe(at(here)),
  );
});

/** Asks for a code from somewhere, and guesses five times. Answers how many of the guesses were looked at. */
const guessFrom = (ip: string) =>
  request().pipe(
    Effect.flatMap((token) => Effect.replicateEffect(outcome(Entrance.enterCode(token, Redacted.make("0"))), 5)),
    Effect.map((answers) => Array.filter(answers, isLookedAt).length),
    Effect.catchTag("TooMany", () => Effect.succeed(0)),
    at(ip),
  );

layer(World.layer, { buildPerTest: true })("A code", (test) => {
  test.effect("from a mail is guessed ten times a day by one stranger and twenty times by all, which the log has", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      const alone = yield* Effect.replicateEffect(guessFrom(afar), 4);
      const day = yield* Effect.forEach(Array.range(1, 23), (hour) =>
        Effect.andThen(TestClock.adjust("1 hour"), guessFrom(`192.0.${hour}.1`)),
      );
      assert.strictEqual(Number.sumAll(alone), 10);
      assert.strictEqual(Number.sumAll(day), 10);

      const { activities } = tables;
      const failed = and(eq(activities.userId, person.id), sql`${activities.activity} ->> '_tag' = 'SignInFailed'`);
      assert.strictEqual(yield* Database.use(({ read }) => read.$count(activities, failed)), 20);
    }).pipe(at(here)),
  );

  test.effect("for the second step is guessed no more often, and whoever could be known the password of is told", () =>
    Effect.gen(function* () {
      const { person } = yield* register();
      const { shown } = yield* withAuthenticator(person);
      const { token } = yield* signIn();
      const guess = (ip: string) =>
        outcome(
          Entrance.showSecondStep("customer", token, { code: Redacted.make("0000-0000-0000-0000") }).pipe(at(ip)),
        );
      const guesses = yield* Effect.replicateEffect(guess(afar), 11);
      assert.deepStrictEqual(guesses, [...Array.replicate("totp_wrong", 10), "TooMany"]);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("SecondStepLocked"), 1);
      yield* TestClock.adjust("5 minutes");
      const right = Entrance.showSecondStep("customer", token, yield* shown);
      assert.strictEqual(yield* outcome(right.pipe(at(afar))), "TooMany");
      assert.strictEqual(yield* outcome(right), "done");
    }).pipe(at(here)),
  );
});

layer(World.layer, { buildPerTest: true })("A link for a new password", (test) => {
  test.effect("of staff is sent to nobody without end", () =>
    Effect.gen(function* () {
      yield* World.installed({ name: "Root", email: root, password });
      const requestFrom = (ip: string) => outcome(Entrance.requestReset(root).pipe(at(ip)));
      assert.deepStrictEqual(yield* Effect.replicateEffect(requestFrom(afar), 11), [
        ...Array.replicate("done", 10),
        "TooMany",
      ]);
      assert.strictEqual(yield* requestFrom(here), "done");
      yield* Effect.forEach(Array.range(1, 24), (hour) =>
        Effect.andThen(TestClock.adjust("1 hour"), Effect.replicateEffect(requestFrom(`192.0.${hour}.1`), 5)),
      );
      yield* World.work;
      assert.isAtMost(yield* World.mailsOf("ResetPassword"), 40);
    }),
  );
});
