/** What the daily work has done. */
import { sql } from "drizzle-orm";
import { check, index, integer, pgEnum, snakeCase, unique, uuid } from "drizzle-orm/pg-core";

import { DailyTask } from "#domain/DailyWork";
import type { CustomerId, DailyEntryId, DomainId, InvoiceId, OrderId, ServiceId, TicketId } from "#domain/Ids";
import { Trouble } from "#domain/Job";

import { day, id, instant, json } from "../columns.ts";
import { customers } from "./customers.ts";
import { domains, invoices, orders, services } from "./sales.ts";
import { tickets } from "./support.ts";

export const dailyTask = pgEnum("daily_task", DailyTask.literals);

/** A day on which it ran, once or more often. */
export const dailyDays = snakeCase.table("daily_days", {
  day: day().primaryKey(),
  beganAt: instant().notNull(),
  endedAt: instant(),
  /** There are too many of these for an entry each. */
  compared: integer().notNull().default(0),
  deleted: integer().notNull().default(0),
});

/** One thing that it did, or could not do, for one record. */
export const dailyEntries = snakeCase.table(
  "daily_entries",
  {
    id: id<DailyEntryId>(),
    day: day()
      .notNull()
      .references(() => dailyDays.day, { onDelete: "cascade" }),
    task: dailyTask().notNull(),
    customerId: uuid()
      .$type<CustomerId>()
      .references(() => customers.id, { onDelete: "cascade" }),
    invoiceId: uuid()
      .$type<InvoiceId>()
      .references(() => invoices.id, { onDelete: "cascade" }),
    orderId: uuid()
      .$type<OrderId>()
      .references(() => orders.id, { onDelete: "cascade" }),
    serviceId: uuid()
      .$type<ServiceId>()
      .references(() => services.id, { onDelete: "cascade" }),
    domainId: uuid()
      .$type<DomainId>()
      .references(() => domains.id, { onDelete: "cascade" }),
    ticketId: uuid()
      .$type<TicketId>()
      .references(() => tickets.id, { onDelete: "cascade" }),
    trouble: json(Trouble),
  },
  (t) => {
    const subjects = [t.customerId, t.invoiceId, t.orderId, t.serviceId, t.domainId, t.ticketId] as const;
    return [
      unique("daily_entries_once")
        .on(t.day, t.task, ...subjects)
        .nullsNotDistinct(),
      index().on(t.day, t.id),
      // Tickets are the only ones of these that are deleted by the many.
      index().on(t.ticketId),
      check(
        "daily_entries_one_subject",
        sql`num_nonnulls(${sql.join([...subjects], sql`, `)}) = 1 or (${t.trouble} is not null and num_nonnulls(${sql.join([...subjects], sql`, `)}) = 0)`,
      ),
    ];
  },
);
