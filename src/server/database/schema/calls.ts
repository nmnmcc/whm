/** What modules were asked by wsctl, and what they answered. */
import { sql } from "drizzle-orm";
import { boolean, integer, index, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { Schema } from "effect";

import type { CustomerId, ModuleLogId } from "#domain/Ids";
import { Names } from "#domain/Job";
import { Matter } from "#domain/Matter";

import { id, instant, json } from "../columns.ts";
import { customers } from "./customers.ts";

/** A call to a panel, registrar or gateway, without its secrets. */
export const moduleLogs = snakeCase.table(
  "module_logs",
  {
    id: id<ModuleLogId>(),
    /** Whose services, domains or payments the call was about. What it says of them goes with their account. */
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** The records that it was about. */
    matters: json(Schema.Array(Matter)).notNull(),
    /** Their IDs, as in the other logs. */
    names: json(Names)
      .notNull()
      .generatedAlwaysAs(sql`jsonb_path_query_array(matters, '$[*].id')`),
    module: text().notNull(),
    action: text().notNull(),
    request: text().notNull(),
    response: text().notNull(),
    failed: boolean().notNull(),
    /** How long the answer took, in milliseconds. What another system tells by itself took none. */
    took: integer(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.customerId), index().on(t.createdAt), index("module_logs_names").using("gin", t.names)],
);
