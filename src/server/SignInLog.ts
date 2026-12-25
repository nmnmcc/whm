/** What the log of wsctl says of how somebody signed in. */
import { and, desc, eq, inArray, isNotNull, max, type SQL, sql } from "drizzle-orm";
import { Array, Effect, Equal, Option, Result } from "effect";

import type { CustomerId, UserId } from "#domain/Ids";
import type { Person } from "#domain/Person";
import type { SignInEvent } from "#domain/Sessions";
import type { SignInWay } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";

const { activities } = tables;

/** Staff are found by who acted, as others act for customers as well. */
const isAbout = (person: Person): SQL =>
  person._tag === "Admin" ? eq(activities.actorId, person.id) : eq(activities.userId, person.id);

const tag = sql<string>`${activities.activity} ->> '_tag'`;

/** How many entries are looked at, and how many are shown of what they come to. */
const [seen, most] = [100, 10];

/** Tries that failed one after the other in the same way and from the same place say no more than one of them. */
const isAlike = (one: SignInEvent, other: SignInEvent) =>
  one.outcome._tag === "Refused" &&
  other.outcome._tag === "Refused" &&
  one.outcome.guessed === other.outcome.guessed &&
  one.ip === other.ip &&
  Equal.equals(one.device, other.device);

const gathered = Array.match({
  onEmpty: (): ReadonlyArray<SignInEvent> => [],
  onNonEmpty: (events: Array.NonEmptyReadonlyArray<SignInEvent>) =>
    Array.map(Array.groupWith(events, isAlike), (alike) => {
      const [last] = alike;
      const { outcome } = last;
      return outcome._tag === "Refused" ? { ...last, outcome: { ...outcome, times: alike.length } } : last;
    }),
});

/** The last times that somebody signed in or tried to, the newest first. */
export const recent = Effect.fn("SignInLog.recent")(function* (person: Person) {
  const { read } = yield* Database;
  const { activity, createdAt, id, ip } = activities;
  const found = yield* read
    .select({ id, activity, ip, at: createdAt })
    .from(activities)
    .where(and(isAbout(person), inArray(tag, ["SignedIn", "SignInFailed"])))
    .orderBy(desc(id))
    .limit(seen);
  const events = Array.filterMap(found, ({ activity: done, ...where }): Result.Result<SignInEvent, void> => {
    if (done._tag === "SignedIn") {
      return Result.succeed({ ...where, device: done.device, outcome: { _tag: "Entered", ways: done.ways } });
    }
    return done._tag === "SignInFailed"
      ? Result.succeed({ ...where, device: done.device, outcome: { _tag: "Refused", guessed: done.guessed, times: 1 } })
      : Result.failVoid;
  });
  return Array.take(gathered(events), most);
});

/** When somebody was in each of their accounts for the last time. */
export const lastEntries = Effect.fn("SignInLog.lastEntries")(function* (userId: UserId) {
  const { read } = yield* Database;
  const { createdAt, customerId } = activities;
  const found = yield* read
    .select({ customerId, at: max(createdAt) })
    .from(activities)
    .where(and(eq(activities.userId, userId), isNotNull(customerId), inArray(tag, ["SignedIn", "AccountEntered"])))
    .groupBy(customerId);
  return (id: CustomerId) =>
    Option.getOrNull(
      Option.flatMapNullishOr(
        Array.findFirst(found, (entry) => entry.customerId === id),
        ({ at }) => at,
      ),
    );
});

/** When somebody signed in for the last time with what has no record of its own that says so. */
export const lastUses = Effect.fn("SignInLog.lastUses")(function* (person: Person) {
  const { read } = yield* Database;
  const way = sql<SignInWay>`jsonb_array_elements_text(${activities.activity} -> 'ways')`;
  const uses = read
    .select({ way: way.as("way"), at: activities.createdAt })
    .from(activities)
    .where(and(isAbout(person), eq(tag, "SignedIn")))
    .as("uses");
  const found = yield* read
    .selectDistinctOn([uses.way], { way: uses.way, at: uses.at })
    .from(uses)
    .orderBy(uses.way, desc(uses.at));
  const last = (one: SignInWay) =>
    Option.getOrNull(
      Option.map(
        Array.findFirst(found, ({ way: used }) => used === one),
        ({ at }) => at,
      ),
    );
  return { password: last("password"), totp: last("totp"), recovery_code: last("recovery_code"), mail: last("mail") };
});
