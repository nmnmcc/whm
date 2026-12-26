/** Amounts in the default currency, wherever they are kept, when another one becomes the default. */
import { getColumns, is, isNotNull, or, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { Array, Effect, Option, pipe, Predicate, Record, Schema, Struct } from "effect";

import type { Quoted } from "#domain/Money";
import { converting, holds, inAnother } from "#domain/OwnAmount";

import { kindOf } from "./database/columns.ts";
import { Writer } from "./database/Database.ts";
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
