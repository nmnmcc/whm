/**
 * What is known of the secrets by which other systems know wsctl: when each was entered and by whom, and until when it is
 * good. The secrets themselves are sealed, with the connections.
 */
import { and, eq, isNotNull, min } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { CalendarDate } from "#domain/CalendarDate";
import { type Connection, keyOf } from "#domain/Connections";

import { actingAdmin } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Office } from "./Operation.ts";

const { connectionSecrets } = tables;
const target = [connectionSecrets.connection, connectionSecrets.setting];

/** Notes that secrets of a connection were entered just now, by whoever does this. */
export const entered = Effect.fn("ConnectionSecrets.entered")(function* (
  one: Connection,
  settings: Array.NonEmptyReadonlyArray<string>,
  endsOn: CalendarDate | null,
) {
  const writer = yield* Writer;
  const { now: changedAt } = yield* Office;
  const told = { changedAt, adminId: yield* actingAdmin, endsOn };
  const connection = keyOf(one);
  yield* writer
    .insert(connectionSecrets)
    .values(Array.map(settings, (setting) => ({ connection, setting, ...told })))
    .onConflictDoUpdate({ target, set: told });
});

/** Notes until when a secret is good that stays as it is. */
export const lasts = Effect.fn("ConnectionSecrets.lasts")(function* (
  one: Connection,
  setting: string,
  endsOn: CalendarDate | null,
) {
  const writer = yield* Writer;
  yield* writer
    .insert(connectionSecrets)
    .values({ connection: keyOf(one), setting, endsOn })
    .onConflictDoUpdate({ target, set: { endsOn } });
});

/** Forgets a secret that is not there any more, or all of a connection. */
export const forget = Effect.fn("ConnectionSecrets.forget")(function* (one: Connection, setting?: string) {
  const writer = yield* Writer;
  yield* writer
    .delete(connectionSecrets)
    .where(
      and(
        eq(connectionSecrets.connection, keyOf(one)),
        setting === undefined ? undefined : eq(connectionSecrets.setting, setting),
      ),
    );
});

/** What is known of the secrets of a connection. */
export const of = Effect.fn("ConnectionSecrets.of")(function* (one: Connection) {
  const { read } = yield* Database;
  const found = yield* read.query.connectionSecrets.findMany({
    where: { connection: keyOf(one) },
    columns: { setting: true, changedAt: true, endsOn: true },
    with: { admin: { columns: { name: true } } },
  });
  return Array.map(found, ({ admin, setting: name, ...known }) => ({ name, ...known, changedBy: admin?.name ?? null }));
});

/** The day until which every secret of a connection is good, by `keyOf` the connection, as far as staff have said so. */
export const endings = Effect.gen(function* () {
  const { read } = yield* Database;
  const { connection, endsOn } = connectionSecrets;
  const found = yield* read
    .select({ connection, endsOn: min(endsOn) })
    .from(connectionSecrets)
    .where(isNotNull(endsOn))
    .groupBy(connection);
  return new Map(Array.flatMap(found, (one) => (one.endsOn === null ? [] : [[one.connection, one.endsOn] as const])));
}).pipe(Effect.withSpan("ConnectionSecrets.endings"));
