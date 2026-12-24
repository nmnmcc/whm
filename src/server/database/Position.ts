/** The order that staff give to records, each of which has a position. */
import { type AnyColumn, getColumnTable, sql } from "drizzle-orm";
import { Array } from "effect";

/** The position after all others. */
export const last = (position: AnyColumn) =>
  sql<number>`(select coalesce(max(${position}), 0) + 1 from ${getColumnTable(position)})`;

/** The place that a record has in a list of IDs. */
export const placeIn = (ids: ReadonlyArray<string>, id: AnyColumn) =>
  sql<number>`array_position(array[${sql.join(
    Array.map(ids, (each) => sql`${each}`),
    sql`, `,
  )}]::text[], ${id}::text)`;
