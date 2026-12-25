/** What of the books was handed to an accountant. */
import { index, snakeCase, text, uuid } from "drizzle-orm/pg-core";

import type { Month } from "#domain/CalendarDate";
import type { AdminId, BookedId, BooksHandoverId } from "#domain/Ids";
import { BookAccounts } from "#domain/Settings";

import { id, instant, json } from "../columns.ts";
import { admins } from "./system.ts";

/** Entries of a month that were handed over together. */
export const booksHandovers = snakeCase.table(
  "books_handovers",
  {
    id: id<BooksHandoverId>(),
    month: text().$type<Month>().notNull(),
    /** The accounts of that time, so that its files stay as they were. */
    accounts: json(BookAccounts).notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    handedAt: instant().notNull(),
  },
  (t) => [index().on(t.month), index().on(t.adminId)],
);

/** What went with each. It is in one of several tables, all of which only grow. */
export const booksHanded = snakeCase.table(
  "books_handed",
  {
    entryId: uuid().$type<BookedId>().primaryKey(),
    handoverId: uuid()
      .$type<BooksHandoverId>()
      .notNull()
      .references(() => booksHandovers.id, { onDelete: "cascade" }),
  },
  (t) => [index().on(t.handoverId)],
);
