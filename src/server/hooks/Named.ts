/** What the conditions of hooks name, as a record that goes leaves another in its place. */
import { sql } from "drizzle-orm";

import { Writer } from "../database/Database.ts";
import * as tables from "../database/schema/index.ts";

const { hooks } = tables;

/** Names `successor` wherever the conditions of a hook named `id` under `key`. */
export const replace = (key: "departments" | "ticketStatuses", id: string, successor: string) =>
  Writer.use((writer) => {
    const named = sql`${hooks.conditions} -> ${key}::text`;
    return writer
      .update(hooks)
      .set({
        conditions: sql`jsonb_set(${hooks.conditions}, array[${key}::text], (
          select jsonb_agg(distinct case when each = ${id}::text then ${successor}::text else each end)
          from jsonb_array_elements_text(${named}) as each))`,
      })
      .where(sql`${named} @> jsonb_build_array(${id}::text)`);
  });
