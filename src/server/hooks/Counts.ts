/** How often each event happens, for whoever chooses what a hook or a colleague is told of. */
import { count, gte, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe } from "effect";

import { EventName, needsOfEvent } from "#domain/Hooks";
import { countedDays } from "#domain/Notifications";
import { grants } from "#domain/Permission";

import { Database } from "../database/Database.ts";
import { activities } from "../database/schema/index.ts";
import { Office } from "../Operation.ts";
import * as Staff from "../Staff.ts";

/** How often the events have happened lately that whoever asks may see. */
export const counts = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now } = yield* Office;
  const { permissions } = yield* Staff.self;
  const tag = sql<string>`${activities.activity} ->> '_tag'`;
  const found = yield* read
    .select({ tag, count: count() })
    .from(activities)
    .where(gte(activities.createdAt, DateTime.subtract(now, { days: countedDays })))
    .groupBy(tag);
  return Array.flatMap(found, (one) =>
    pipe(
      Array.findFirst(EventName.literals, (event) => event === one.tag && grants(permissions, needsOfEvent[event])),
      Option.match({ onNone: () => [], onSome: (event) => [{ event, count: one.count }] }),
    ),
  );
});
