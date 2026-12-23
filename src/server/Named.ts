/** What the conditions of hooks, rules and lists name, as a record that goes leaves another in its place. */
import { sql } from "drizzle-orm";
import { Effect } from "effect";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";

const { hooks, ticketRules, ticketViews } = tables;

/** Names `successor` wherever a condition names `id`. IDs are the same nowhere else, whatever kind of record they are of. */
export const replace = Effect.fnUntraced(function* (id: string, successor: string) {
  const writer = yield* Writer;
  yield* Effect.forEach(
    [hooks, ticketRules, ticketViews],
    (table) =>
      writer
        .update(table)
        .set({
          conditions: sql`replace(${table.conditions}::text, to_jsonb(${id}::text)::text, to_jsonb(${successor}::text)::text)::jsonb`,
        })
        .where(sql`position(to_jsonb(${id}::text)::text in ${table.conditions}::text) > 0`),
    { discard: true },
  );
});
