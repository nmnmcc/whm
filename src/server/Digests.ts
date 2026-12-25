/** What administrators do not want a mail about each time, but one with all of it once a day, at an hour of their own day. */
import { and, eq, isNull, lt, min } from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe } from "effect";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mailAdmin } from "./Jobs.ts";
import { Office, office, operation } from "./Operation.ts";

const { admins, digestEntries } = tables;

/** Keeps what a mail would have said until the one that has all of the day. A mail that is sent once more is there already. */
export const keep = Effect.fnUntraced(function* (
  entry: Pick<typeof digestEntries.$inferInsert, "adminId" | "link" | "mailId" | "names" | "subject">,
) {
  const writer = yield* Writer;
  const createdAt = yield* DateTime.now;
  yield* writer
    .insert(digestEntries)
    .values({ ...entry, createdAt })
    .onConflictDoNothing();
});

/** The last moment at which it was a certain hour of the day in a time zone. */
const lastTime = (now: DateTime.Utc, hour: number, zone: DateTime.TimeZone): DateTime.Zoned => {
  const today = DateTime.setParts(DateTime.setZone(now, zone), { hour, minute: 0, second: 0, millisecond: 0 });
  return DateTime.isGreaterThan(today, now) ? DateTime.subtract(today, { days: 1 }) : today;
};

/** Sends everybody what was gathered for them until the hour at which they want it, if there is anything. */
export const order = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now, settings } = yield* office;
  const waiting = yield* read
    .select({
      id: admins.id,
      hour: admins.digestHour,
      timeZone: admins.timeZone,
      since: min(digestEntries.createdAt),
    })
    .from(digestEntries)
    .innerJoin(admins, eq(admins.id, digestEntries.adminId))
    .where(and(isNull(digestEntries.toldAt), eq(admins.disabled, false)))
    .groupBy(admins.id);
  const due = Array.flatMap(waiting, ({ hour, id, since, timeZone }) => {
    const zone = pipe(
      Option.fromNullOr(timeZone),
      Option.flatMap(DateTime.zoneFromString),
      Option.getOrElse(() => settings.timeZone),
    );
    const until = lastTime(now, hour, zone);
    return since !== null && DateTime.isLessThan(since, until) ? [{ id, until: DateTime.toUtc(until) }] : [];
  });
  yield* Effect.forEach(due, ({ id, until }) =>
    operation(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const { now: toldAt } = yield* Office;
        const told = yield* writer
          .update(digestEntries)
          .set({ toldAt })
          .where(and(eq(digestEntries.adminId, id), isNull(digestEntries.toldAt), lt(digestEntries.createdAt, until)))
          .returning({ id: digestEntries.id });
        if (Array.isReadonlyArrayNonEmpty(told)) yield* mailAdmin(id, { _tag: "StaffDigest", adminId: id, toldAt });
      }),
    ),
  );
}).pipe(Effect.withSpan("Digests.order"));
