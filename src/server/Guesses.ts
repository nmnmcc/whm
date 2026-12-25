/**
 * Counts what is tried for an address until it is right: passwords, codes from
 * mails, and codes of second steps. After too many wrong ones none is looked at
 * for a while. It is the same for an address that is nobody's, so that nobody
 * learns whose is one. The ways on which there is nothing to guess stay open.
 *
 * Whoever wants to shut somebody out could try wrong ones for them. So the
 * browsers with which they sign in are counted by themselves. Of strangers, each
 * network has a share that is smaller than what all of them have together, so
 * that no single one closes a way for the others. Besides, a network from which
 * somebody fails too often to sign in as staff is closed as a whole.
 *
 * Whoever comes in has shown that the wrong ones of theirs were mistakes, and
 * nothing about those of others. So no more than theirs are taken off.
 */
import { eq, lte, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Order, Predicate, Redacted } from "effect";
import { IpNetwork } from "effect/net";

import type { Realm } from "#domain/Access";
import { passwordPolicy, TooMany } from "#domain/Errors";
import type { Person } from "#domain/Person";
import type { Email } from "#domain/Text";
import type { Guessed } from "#domain/Vocabulary";

import { Actor, columns } from "./Actor.ts";
import * as Arrivals from "./Arrivals.ts";
import * as Blocks from "./Blocks.ts";
import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import * as Limits from "./Limits.ts";
import type { Login } from "./Logins.ts";
import * as Logins from "./Logins.ts";
import { asked, auditPerson, first, Office, operation } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";

const { wrongTries } = tables;

/**
 * How many wrong ones one stranger and all of them together have, within which time, and for how long none is looked at
 * then. A code is so short that a year of guessing must not find it, while a password was chosen not to be guessed.
 */
const kinds = {
  password: { policy: passwordPolicy, each: 10, all: 30, pause: Duration.minutes(15) },
  mail_code: { policy: "wrong mail code", each: 10, all: 20, pause: Duration.days(1) },
  second_step: { policy: "wrong second step", each: 10, all: 20, pause: Duration.days(1) },
} as const satisfies Record<Guessed, unknown>;

interface Counter {
  /** What is counted, by a digest, as it has the address of a person. */
  readonly subject: Uint8Array;
  readonly most: number;
  readonly pause: Duration.Duration;
  /** From where nobody comes in then, if it is not only about one address. */
  readonly network: IpNetwork.IpNetwork | null;
}

/** What somebody is about to try. */
interface Guess {
  readonly kind: Guessed;
  readonly email: Email;
  readonly login: Option.Option<Login>;
  /** From what is counted for them alone to what is counted for the most. */
  readonly counters: Array.NonEmptyReadonlyArray<Counter>;
}

/** A counter with one more try, how many are left if that is wrong, and until when there are no others. */
interface Tried extends Counter {
  readonly triesLeft: number;
  readonly until: DateTime.Utc;
}

const digestOf = (...parts: ReadonlyArray<string>) => Tokens.digestOf(Redacted.make(Array.join(parts, " ")));

/** Who tries something for an address, by the network of a stranger. Nobody if it is a browser with which its owner signs in. */
export const strangerFor = Effect.fnUntraced(function* (login: Option.Option<Login>) {
  const { ip } = columns(yield* Actor);
  const arriving = yield* Arrivals.Arrival;
  return Option.exists(login, (one) => Arrivals.isOf(arriving, one)) ? null : Limits.strangerOf(ip);
});

/** What counts the wrong passwords of a whole network where staff sign in, if the operator wants that. */
const networkOf = Effect.fnUntraced(function* (realm: Realm) {
  const { ip } = columns(yield* Actor);
  const shared = realm === "staff" ? yield* Blocks.pauseFor(ip) : null;
  if (shared === null) return [];
  const counter: Counter = { ...shared, subject: yield* digestOf(realm, IpNetwork.format(shared.network)) };
  return [counter];
});

/** What counts the tries for an address, from where a visitor is. */
export const of = Effect.fn("Guesses.of")(function* (
  kind: Guessed,
  realm: Realm,
  email: Email,
  login: Option.Option<Login>,
) {
  const { all, each, pause } = kinds[kind];
  const stranger = yield* strangerFor(login);
  const own: Counter = {
    subject: yield* digestOf(kind, realm, email, stranger ?? "known"),
    most: each,
    pause,
    network: null,
  };
  const together: Counter = { subject: yield* digestOf(kind, realm, email), most: all, pause, network: null };
  const guess: Guess = {
    kind,
    email,
    login,
    counters: [own, ...(stranger === null ? [] : [together]), ...(kind === "password" ? yield* networkOf(realm) : [])],
  };
  return guess;
});

/** What a try is refused with once there were too many. */
export const refusal = ({ kind }: Pick<Guess, "kind">, { most, pause, until }: Omit<Tried, "triesLeft">) =>
  new TooMany({ policy: kinds[kind].policy, limit: most, seconds: Duration.toSeconds(pause), until });

/** Counts a try, unless there were too many. */
const count = Effect.fnUntraced(function* (guess: Pick<Guess, "kind">, counter: Counter) {
  const { most, pause, subject } = counter;
  const writer = yield* Writer;
  const { now } = yield* Office;
  const isOver = lte(wrongTries.until, now);
  const taken = yield* first(
    writer
      .insert(wrongTries)
      .values({ subject, tries: 1, until: DateTime.addDuration(now, pause) })
      .onConflictDoUpdate({
        target: wrongTries.subject,
        set: {
          tries: sql<number>`case when ${isOver} then 1 else ${wrongTries.tries} + 1 end`,
          until: sql<DateTime.Utc>`case when ${isOver} or ${wrongTries.tries} + 1 >= ${most} then excluded.until else ${wrongTries.until} end`,
        },
        setWhere: sql`${isOver} or ${wrongTries.tries} < ${most}`,
      })
      .returning(),
  );
  if (taken !== undefined) {
    const tried: Tried = { ...counter, triesLeft: Math.max(0, most - taken.tries), until: taken.until };
    return tried;
  }
  const { until } = yield* asked(first(writer.select().from(wrongTries).where(eq(wrongTries.subject, subject))));
  return yield* refusal(guess, { ...counter, until });
});

/**
 * Counts a try before what was tried is looked at, so that nobody gets more of
 * them by trying several at once. If one of the counters has none left, the
 * try is not looked at, and counts nowhere.
 */
export const take = Effect.fn("Guesses.take")(function* (guess: Guess) {
  const { ip } = columns(yield* Actor);
  const closing = Array.findFirst(guess.counters, ({ network }) => Predicate.isNotNull(network));
  const until = Option.isSome(closing) ? yield* Blocks.closedUntil(ip) : null;
  if (Option.isSome(closing) && until !== null) return yield* refusal(guess, { ...closing.value, until });
  return yield* operation(Effect.forEach(guess.counters, (counter) => count(guess, counter)));
});

/** The counter that has the fewest tries left. */
export const tightest = (tried: Array.NonEmptyReadonlyArray<Tried>) =>
  Array.min(
    tried,
    Order.mapInput(Order.Number, ({ triesLeft }: Tried) => triesLeft),
  );

const forget = ({ subject }: Counter) =>
  Writer.use((writer) => writer.delete(wrongTries).where(eq(wrongTries.subject, subject)).returning());

/** Takes the tries of somebody off once they have come in, and leaves those of all others. */
export const giveBack = Effect.fn("Guesses.giveBack")(function* ({ counters: [own, ...others] }: Guess) {
  const writer = yield* Writer;
  const before = yield* first(forget(own));
  if (before === undefined) return;
  const without = { tries: sql<number>`greatest(${wrongTries.tries} - ${before.tries}, 0)` };
  yield* Effect.forEach(
    others,
    ({ subject }) => writer.update(wrongTries).set(without).where(eq(wrongTries.subject, subject)),
    { discard: true },
  );
});

/**
 * Tells somebody that too many wrong ones were tried for them. An attack that
 * goes on fills no mailbox. Whoever has got a code by mail knows of it already.
 */
const tell = Effect.fnUntraced(function* (kind: Guessed, person: Person, until: DateTime.Utc) {
  if (kind === "mail_code" || !(yield* Logins.wants(person, "wrong_tries"))) return;
  if (!(yield* Limits.isFirst(["told of", kind, person.id], "1 day"))) return;
  const { device } = yield* Arrivals.Arrival;
  const { ip } = columns(yield* Actor);
  const where = { until, device, ip };
  const message =
    kind === "password"
      ? ({ _tag: "PasswordLocked", ...where } as const)
      : ({ _tag: "SecondStepLocked", realm: Logins.realmOf(person), ...where } as const);
  yield* mail({ _tag: "Person", person }, message);
});

/** Closes a network if that was the last try from there. From then on the list says it, from which staff can take it. */
const shutIfOver = Effect.fnUntraced(function* ({ network, triesLeft, until, ...counter }: Tried, email: Email) {
  if (triesLeft > 0 || network === null) return;
  yield* Blocks.shut(network, email, until);
  yield* forget({ ...counter, network });
});

const noteFailure = Effect.fnUntraced(function* (person: Person, guessed: Guessed) {
  const { device } = yield* Arrivals.Arrival;
  yield* auditPerson(person, { _tag: "SignInFailed", device, guessed });
});

/** Writes down that a second step was wrong. For the network of a member of staff it counts like a password. */
export const noteWrongStep = Effect.fn("Guesses.noteWrongStep")(function* ({ email, person }: Login) {
  yield* noteFailure(person, "second_step");
  yield* Effect.forEach(
    yield* networkOf(Logins.realmOf(person)),
    (counter) =>
      count({ kind: "password" }, counter).pipe(
        Effect.flatMap((tried) => shutIfOver(tried, email)),
        // It was closed just before, by another try.
        Effect.catchTag("TooMany", () => Effect.void),
      ),
    { discard: true },
  );
});

/** Writes down that what was tried is wrong, and what follows from that if it was the last try. */
export const noteWrong = Effect.fn("Guesses.noteWrong")(function* (
  { email, kind, login }: Guess,
  tried: ReadonlyArray<Tried>,
) {
  yield* Effect.forEach(tried, (counter) => shutIfOver(counter, email), { discard: true });
  if (Option.isNone(login)) return;
  const { person } = login.value;
  yield* kind === "second_step" ? noteWrongStep(login.value) : noteFailure(person, kind);
  const over = Array.findFirst(tried, ({ network, triesLeft }) => network === null && triesLeft === 0);
  if (Option.isSome(over)) yield* tell(kind, person, over.value.until);
});
