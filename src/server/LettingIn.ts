/**
 * Lets somebody in who has shown the first thing of their sign-in and has lost
 * the second. A customer does that on a device where they are signed in
 * already, and for an administrator a colleague does. Whoever only knows the
 * password can ask as well, so the one who answers has to pick the number that
 * the browser shows out of three. A wrong one refuses it, and then the
 * password has to be shown again.
 */
import { and, desc, eq, gt } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Order, type Redacted } from "effect";
import { SecureRandom } from "effect/crypto";

import { NotFound } from "#domain/Errors";
import type { LetInId } from "#domain/Ids";
import type { Person } from "#domain/Person";

import { Actor, columns } from "./Actor.ts";
import { Arrival } from "./Arrivals.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Guesses from "./Guesses.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import type { Login } from "./Logins.ts";
import * as Logins from "./Logins.ts";
import { asked, auditPerson, first, Office, operation } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Sessions from "./Sessions.ts";
import * as SignIns from "./SignIns.ts";

const { letIns, signIns } = tables;

/** So few that nobody presses something in the end only to have quiet. */
const asks = { each: { limit: 3, window: "1 hour" }, all: { limit: 5, window: "1 hour" } } as const;

/** How long a browser waits. A colleague has to be called first. */
const patience = { customer: Duration.minutes(5), staff: Duration.minutes(10) };

/** How long it may take to go on once it was let in. */
const moment = Duration.minutes(2);

/** The number that the browser shows, and two others. */
const drawn = Effect.gen(function* () {
  const random = yield* SecureRandom.SecureRandom;
  const number = yield* random.intBetween(10, 99);
  const others = Array.filter(Array.range(10, 99), (other) => other !== number);
  return [number, ...Array.take(yield* random.shuffle(others), 2)] as const;
});

/** Has a browser wait to be let in, with another number than before. */
export const ask = Effect.fn("LettingIn.ask")(function* (login: Login, token: Redacted.Redacted) {
  const { person } = login;
  yield* Limits.allowShared("let in", person.id, yield* Guesses.strangerFor(Option.some(login)), asks);
  return yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { now } = yield* Office;
      const signIn = yield* SignIns.prolong(token, "second_step");
      const { ip } = columns(yield* Actor);
      const { device } = yield* Arrival;
      const [number, ...others] = yield* drawn;
      yield* writer.delete(letIns).where(eq(letIns.signIn, signIn));
      yield* writer.insert(letIns).values({
        signIn,
        number,
        // In the order of their size, so that nothing tells which one it is.
        numbers: Array.sort([number, ...others], Order.Number),
        ip,
        device,
        createdAt: now,
        expiresAt: DateTime.addDuration(now, patience[Logins.realmOf(person)]),
      });
    }),
  );
});

/** What a browser shows that waits. */
export const waiting = Effect.fn("LettingIn.waiting")(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const { expiresAt, isLetIn, number } = letIns;
  const found = yield* first(
    read
      .select({ number, expiresAt, isLetIn })
      .from(letIns)
      .where(and(eq(letIns.signIn, yield* Tokens.digestOf(token)), gt(letIns.expiresAt, now))),
  );
  return found ?? null;
});

/** Goes on with a browser that was let in. The sign-in that it belongs to ends with that. */
export const goOn = Effect.fn("LettingIn.goOn")(function* (token: Redacted.Redacted) {
  const found = yield* waiting(token);
  if (found?.isLetIn !== true) return yield* refuse("not_let_in");
  return yield* SignIns.take(token, "second_step");
});

/** The browsers of somebody that wait. */
const waitingOf = Effect.fnUntraced(function* (person: Person) {
  const { now } = yield* Office;
  return and(Logins.isOf(signIns, person), gt(letIns.expiresAt, now), eq(letIns.isLetIn, false));
});

/** The browsers that wait to be let in as somebody, the last one first. */
export const list = Effect.fn("LettingIn.list")(function* (person: Person) {
  const { read } = yield* Database;
  const { createdAt, device, expiresAt, id, ip, numbers } = letIns;
  return yield* read
    .select({ id, device, ip, createdAt, expiresAt, numbers })
    .from(letIns)
    .innerJoin(signIns, eq(signIns.digest, letIns.signIn))
    .where(yield* waitingOf(person))
    .orderBy(desc(createdAt));
});

/** Lets a browser in if that is the number which it shows, and refuses it if not. Answers whether it was let in. */
export const answer = Effect.fn("LettingIn.answer")(function* (person: Person, id: LetInId, number: number | null) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { device, signIn, ...found } = yield* asked(
    first(
      writer
        .select({ device: letIns.device, number: letIns.number, signIn: letIns.signIn })
        .from(letIns)
        .innerJoin(signIns, eq(signIns.digest, letIns.signIn))
        .where(and(eq(letIns.id, id), yield* waitingOf(person)))
        .for("update"),
    ),
  );
  const isLetIn = number === found.number;
  yield* isLetIn
    ? writer
        .update(letIns)
        .set({ isLetIn, expiresAt: DateTime.addDuration(now, moment) })
        .where(eq(letIns.id, id))
    : writer.delete(signIns).where(eq(signIns.digest, signIn));
  yield* auditPerson(person, { _tag: isLetIn ? "LetIn" : "LetInRefused", device });
  return isLetIn;
});

/** The same for whoever is signed in. Where they came in without the second step themselves, they let nobody in. */
export const listOwn = Effect.fn("LettingIn.listOwn")(function* (person: Person, here: Redacted.Redacted) {
  return (yield* Sessions.isShown(here)) ? yield* list(person) : [];
});

/** Lets another browser of theirs in, or refuses it. Answers whether it was let in. */
export const answerOwn = Effect.fn("LettingIn.answerOwn")(function* (
  person: Person,
  here: Redacted.Redacted,
  id: LetInId,
  number: number | null,
) {
  return yield* (yield* Sessions.isShown(here)) ? answer(person, id, number) : new NotFound();
});
