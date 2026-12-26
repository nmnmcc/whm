/** Amounts in the default currency, wherever they are kept, when another one becomes the default. */
import { getColumns, getTableName, is, isNotNull, or, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { Array, Effect, Option, pipe, Predicate, Record, Schema, Struct } from "effect";

import { type OwnAmountCounts, OwnAmountPlace } from "#domain/Currencies";
import type { Quoted } from "#domain/Money";
import { converting, hasOwn, holds, inAnother } from "#domain/OwnAmount";

import { kindOf } from "./database/columns.ts";
import { Database, Writer } from "./database/Database.ts";
import * as schema from "./database/schema/index.ts";

/** The tables that have any, with the columns that do, by the type of what these hold. */
export const places = pipe(
  Record.values(schema),
  Array.filter((each): each is typeof each & PgTable => is(each, PgTable)),
  Array.map((table) => ({
    table,
    columns: Array.getSomes(
      Array.map(Record.toEntries(getColumns(table)), ([key, column]) =>
        Option.map(
          Option.filter(kindOf(column), (kind) => holds(kind)),
          (kind) => ({ key, column, kind }),
        ),
      ),
    ),
  })),
  Array.filter(({ columns }) => Array.isReadonlyArrayNonEmpty(columns)),
);

/** How many records of each kind have any, of those that have one. */
export const counts = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* Effect.forEach(
    places,
    Effect.fnUntraced(function* ({ columns, table }) {
      const rows = yield* read
        .select(Record.fromEntries(Array.map(columns, ({ column, key }) => [key, column])))
        .from(table)
        .where(or(...Array.map(columns, ({ column }) => isNotNull(column))));
      const having = Array.filter(rows, (row) =>
        Array.some(columns, ({ key, kind }) => hasOwn(Schema.make<Schema.Top>(kind), row[key])),
      );
      return { place: yield* Schema.decodeUnknownEffect(OwnAmountPlace)(getTableName(table)), count: having.length };
    }),
  );
  return Array.filter(found, ({ count }) => count > 0) satisfies OwnAmountCounts;
}).pipe(Effect.orDie, Effect.withSpan("OwnAmounts.counts"));

/** Says all of them in another currency, so that each is worth what it was. */
export const convertAll = Effect.fn("OwnAmounts.convertAll")(function* (from: Quoted, to: Quoted) {
  const writer = yield* Writer;
  const into = converting(from, to);
  yield* Effect.forEach(
    places,
    Effect.fnUntraced(function* ({ columns, table }) {
      const hasAny = or(...Array.map(columns, ({ column }) => isNotNull(column)));
      const kept = yield* writer
        .select(Record.fromEntries(Array.map(columns, ({ column, key }) => [key, column])))
        .from(table)
        .where(hasAny)
        .for("update");
      const changes = yield* Effect.forEach(
        columns,
        Effect.fnUntraced(function* ({ column, key, kind }) {
          const said = inAnother(Schema.make<Schema.Top>(kind));
          const cases = yield* Effect.forEach(
            Array.dedupe(Array.filter(Array.map(kept, Struct.get(key)), Predicate.isNotNullish)),
            (value) =>
              Effect.map(
                Effect.orDie(Effect.fromOption(said(value, into))),
                (next) => sql`when ${sql.param(value, column)} then ${sql.param(next, column)}`,
              ),
          );
          return [
            key,
            Array.isReadonlyArrayEmpty(cases)
              ? sql`${column}`
              : sql`case ${column} ${sql.join(cases, sql` `)} else ${column} end`,
          ] as const;
        }),
      );
      // All of a row at once, as its amounts have to fit each other.
      yield* writer.update(table).set(Record.fromEntries(changes)).where(hasAny);
    }),
    { discard: true },
  );
});
