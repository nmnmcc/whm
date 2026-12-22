/** What modules were asked by wsctl, and what they answered. */
import { sql } from "drizzle-orm";
import { boolean, index, snakeCase, text, uuid } from "drizzle-orm/pg-core";

import type { CustomerId, ModuleLogId } from "#domain/Ids";

import { id, instant } from "../columns.ts";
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
    module: text().notNull(),
    action: text().notNull(),
    request: text().notNull(),
    response: text().notNull(),
    failed: boolean().notNull(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.customerId)],
);
