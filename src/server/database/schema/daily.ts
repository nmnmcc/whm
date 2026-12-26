/** What the daily work has done. */
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  type PgColumn,
  pgEnum,
  primaryKey,
  snakeCase,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { Amount } from "#domain/Amount";
import { DailyTask, SomeTasks } from "#domain/DailyWork";
import type {
  AdminId,
  CustomerId,
  DailyEntryId,
  DailyRunId,
  DomainId,
  InvoiceId,
  OrderId,
  PostponementId,
  ServiceId,
} from "#domain/Ids";
import type { CurrencyCode } from "#domain/Text";
import { Trouble } from "#domain/Trouble";

import { day, id, instant, json } from "../columns.ts";
import { currencies } from "./catalog.ts";
import { customers } from "./customers.ts";
import { domains, invoices, orders, services } from "./sales.ts";
import { admins } from "./system.ts";

export const dailyTask = pgEnum("daily_task", DailyTask.literals);
export const dailyCause = pgEnum("daily_cause", ["hour", "staff", "command"]);

/** One time that it was ordered, all of it or some tasks. A try after a failure belongs to the same time. */
export const dailyRuns = snakeCase.table(
  "daily_runs",
  {
    id: id<DailyRunId>(),
    /** The day whose work it is. */
    day: day().notNull(),
    cause: dailyCause().notNull(),
    adminId: uuid()
      .$type<AdminId>()
      .references(() => admins.id, { onDelete: "set null" }),
    /** What the API key is called with which a program asked for it. */
    program: text(),
    /** Without them it is all of the daily work. */
    tasks: json(SomeTasks),
    orderedAt: instant().notNull(),
    /** When the last try began, and when one ended. */
    beganAt: instant(),
    endedAt: instant(),
  },
  (t) => [
    /** However many processes see that the hour has come, the work of a day is ordered once. */
    uniqueIndex("daily_runs_once_at_its_hour")
      .on(t.day)
      .where(sql`${t.cause} = 'hour'`),
    check("daily_runs_whole_at_its_hour", sql`${t.cause} <> 'hour' or ${t.tasks} is null`),
    check("daily_runs_has_tasks", sql`${t.tasks} is null or jsonb_array_length(${t.tasks}) > 0`),
    check("daily_runs_staff", sql`${t.cause} = 'staff' or num_nonnulls(${t.adminId}, ${t.program}) = 0`),
    check("daily_runs_began_before_it_ended", sql`${t.endedAt} is null or ${t.beganAt} is not null`),
  ],
);

/** How a task went in the last try. */
export const dailyResults = snakeCase.table(
  "daily_results",
  {
    runId: uuid()
      .$type<DailyRunId>()
      .notNull()
      .references(() => dailyRuns.id, { onDelete: "cascade" }),
    task: dailyTask().notNull(),
    /** For how many things it was done for which there is no entry, as there are too many or they are no records. */
    counted: integer().notNull(),
    /** For how many it was to be done, if that was more than it may do by itself, so that none of it was done. */
    heldBack: integer(),
    endedAt: instant().notNull(),
    /** In milliseconds. */
    took: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.runId, t.task] }), index().on(t.task, t.runId)],
);

/** The record that something is done for. */
const subject = () => ({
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
});
const subjectsOf = (t: Readonly<Record<keyof ReturnType<typeof subject>, PgColumn>>) =>
  [t.customerId, t.invoiceId, t.orderId, t.serviceId, t.domainId] as const;

/** One thing that it did, or could not do, for one record. */
export const dailyEntries = snakeCase.table(
  "daily_entries",
  {
    id: id<DailyEntryId>(),
    runId: uuid()
      .$type<DailyRunId>()
      .notNull()
      .references(() => dailyRuns.id, { onDelete: "cascade" }),
    task: dailyTask().notNull(),
    ...subject(),
    trouble: json(Trouble),
  },
  (t) => {
    const subjects = subjectsOf(t);
    return [
      unique("daily_entries_once")
        .on(t.runId, t.task, ...subjects)
        .nullsNotDistinct(),
      index().on(t.runId, t.id),
      check(
        "daily_entries_one_subject",
        sql`num_nonnulls(${sql.join([...subjects], sql`, `)}) = 1 or (${t.trouble} is not null and num_nonnulls(${sql.join([...subjects], sql`, `)}) = 0)`,
      ),
    ];
  },
);

/** What staff have a task leave alone for a while. */
export const postponements = snakeCase.table(
  "postponements",
  {
    id: id<PostponementId>(),
    task: dailyTask().notNull(),
    ...subject(),
    /** The first day on which it may be done. */
    until: day().notNull(),
  },
  (t) => {
    const subjects = subjectsOf(t);
    return [
      unique("postponements_once")
        .on(t.task, ...subjects)
        .nullsNotDistinct(),
      index().on(t.invoiceId),
      index().on(t.orderId),
      index().on(t.serviceId),
      check("postponements_one_subject", sql`num_nonnulls(${sql.join([...subjects], sql`, `)}) = 1`),
    ];
  },
);

/**
 * Figures of which nobody can tell later how they were at the time, one for each month and currency. The daily work
 * writes them anew every day, so what stands there once a month is over is from its end.
 */
export const monthlyFigures = snakeCase.table(
  "monthly_figures",
  {
    /** Its first day. */
    month: day().notNull(),
    currency: text()
      .$type<CurrencyCode>()
      .notNull()
      .references(() => currencies.code, { onDelete: "cascade" }),
    /** What customers pay again and again, for a month. There is none before the month has begun. */
    recurring: bigint({ mode: "number" }).$type<Amount>(),
    overdue: bigint({ mode: "number" }).$type<Amount>(),
    /** What renews in it, as it was expected on the last day before. There is none of the month in which wsctl began. */
    expected: bigint({ mode: "number" }).$type<Amount>(),
  },
  (t) => [primaryKey({ columns: [t.month, t.currency] })],
);
