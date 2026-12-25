/** What the log of wsctl says of how somebody signed in. */
import { and, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import { Array, Effect, Option, Result } from "effect";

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

/** The last times that somebody signed in or tried to, the newest first. */
export const recent = Effect.fn("SignInLog.recent")(function* (person: Person) {
  const { read } = yield* Database;
  const { activity, createdAt, id, ip } = activities;
  const found = yield* read
    .select({ id, activity, ip, at: createdAt })
    .from(activities)
    .where(and(isAbout(person), inArray(tag, ["SignedIn", "SignInFailed"])))
    .orderBy(desc(id))
    .limit(10);
  return Array.filterMap(found, ({ activity: done, ...where }): Result.Result<SignInEvent, void> => {
    if (done._tag === "SignedIn") {
      return Result.succeed({ ...where, device: done.device, outcome: { _tag: "Entered", ways: done.ways } });
    }
    return done._tag === "SignInFailed"
      ? Result.succeed({ ...where, device: done.device, outcome: { _tag: "Refused", guessed: done.guessed } })
      : Result.failVoid;
  });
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
