/**
 * What modules were asked by wsctl and what they answered, the tests of all
 * connections, the secrets of modules, and what was asked of wsctl itself
 * without an answer.
 */
import { sql } from "drizzle-orm";
import { boolean, index, integer, primaryKey, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { Schema } from "effect";

import type { AdminId, ConnectionTestId, CustomerId, MistakeId, ModuleLogId } from "#domain/Ids";
import { Names } from "#domain/Job";
import { Matter } from "#domain/Matter";
import { Device } from "#domain/Sessions";

import { bytes, id, instant, json, occasion } from "../columns.ts";
import { searchable } from "../Search.ts";
import { customers } from "./customers.ts";
import { admins, settings } from "./system.ts";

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
    occasion: occasion(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.occasion),
    index().on(t.customerId),
    index().on(t.createdAt),
    index().on(t.module, t.id),
    index("module_logs_names").using("gin", t.names),
  ],
);

/** Whether a connection has let wsctl in when it was tested, or saved, which tests it too. */
export const connectionTests = snakeCase.table(
  "connection_tests",
  {
    id: id<ConnectionTestId>(),
    /** Which one, as `keyOf` says it. */
    connection: text().notNull(),
    /** What the other system said if it did not. */
    trouble: text(),
    /** How many milliseconds it took. */
    took: integer().notNull(),
    createdAt: instant().notNull(),
  },
  (t) => [index().on(t.createdAt)],
);

/** The key of the settings of a module, with which goes what is known of them. */
const account = () =>
  text()
    .notNull()
    .references(() => settings.key, { onDelete: "cascade" });

/** Who has entered a secret of a module, and when. The secret itself is sealed among the settings. */
export const moduleSecrets = snakeCase.table(
  "module_secrets",
  {
    account: account(),
    setting: text().notNull(),
    changedAt: instant().notNull(),
    /** Nobody if a program did, or whoever did is gone. */
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.account, t.setting] })],
);

/** The settings of a module before one of its secrets was replaced, for what was signed with that one. */
export const formerSettings = snakeCase.table("former_settings", {
  account: account().primaryKey(),
  /** Sealed for `plugin`, as those in use. */
  sealed: bytes().notNull(),
  until: instant().notNull(),
});

/**
 * At what wsctl itself has failed, so that staff find what somebody tells them
 * the code of. The cause is not here, as it can name anything.
 */
export const mistakes = snakeCase.table(
  "mistakes",
  {
    id: id<MistakeId>(),
    trace: text().notNull().unique(),
    method: text().notNull(),
    path: text().notNull(),
    /** Whose account whoever asked had open. */
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** With what they came. */
    device: json(Device).notNull(),
    /** The version of wsctl that has failed. */
    version: text().notNull(),
    occasion: occasion(),
    createdAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [
    index().on(t.occasion),
    index().on(t.customerId),
    index().on(t.createdAt),
    index("mistakes_searchable").using("gin", sql`${searchable.mistake(t)} gin_trgm_ops`),
  ],
);
