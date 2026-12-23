/** What came here from other systems, and which record there each record here was. */
import { sql } from "drizzle-orm";
import { index, pgEnum, primaryKey, snakeCase, text, uuid } from "drizzle-orm/pg-core";
import { Schema } from "effect";

import type { AdminId, CustomerId, ImportId } from "#domain/Ids";
import { ImportCount, ImportKind, ImportSum } from "#domain/Imports";

import { id, instant, json } from "../columns.ts";
import { customers } from "./customers.ts";
import { admins } from "./system.ts";

export const importKind = pgEnum("import_kind", ImportKind.literals);

/** The imports that were done. One that was only tried leaves nothing behind. */
export const imports = snakeCase.table(
  "imports",
  {
    id: id<ImportId>(),
    /** What the operator calls the other system. IDs are only told apart within it. */
    source: text().notNull(),
    /** Who did it. Without anyone, it was done at the command line. */
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id),
    counts: json(Schema.Array(ImportCount)).notNull(),
    sums: json(Schema.Array(ImportSum)).notNull(),
    doneAt: instant()
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.adminId)],
);

/**
 * Which record of another system a record was, so that nothing comes twice. It outlives the record: what was deleted
 * here does not come back with the next import.
 */
export const origins = snakeCase.table(
  "origins",
  {
    source: text().notNull(),
    kind: importKind().notNull(),
    /** Its ID in the other system. */
    foreignId: text().notNull(),
    /** Its ID here. */
    recordId: uuid().notNull(),
    /** Whose it is, which follows when accounts become one. The ticket of a guest is nobody's. */
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id),
    importId: uuid()
      .$type<ImportId>()
      .notNull()
      .references(() => imports.id),
    /** What tells whether the record is different there now. Is empty once the customer was erased. */
    digest: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.source, t.kind, t.foreignId] }),
    index().on(t.recordId),
    index().on(t.customerId),
    index().on(t.importId, t.kind, t.foreignId),
  ],
);
