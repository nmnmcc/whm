/** What the daily work has done on each day, for the staff. */
import { count, inArray, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Predicate, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import {
  type DailyEntry,
  type DailyEntryFilter,
  type DailyFilter,
  type DailySubject,
  type DailySummary,
  DailyTask,
} from "#domain/DailyWork";
import { pageOf, size } from "#domain/Page";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import { asked, Office } from "./Operation.ts";
import { ofInvoice, ofName, ofOrder, ofProduct } from "./Reference.ts";

/** How long the work may take before somebody has to look. */
const patience = Duration.hours(2);

/** When the daily work has ended the last time, and whether it should have ended again since. */
export const state = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now, settings } = yield* Office;
  const dayOf = (instant: DateTime.Utc) => CalendarDate.ofInstant(DateTime.setZone(instant, settings.timeZone));
  const then = DateTime.subtractDuration(now, patience);
  const hasCome = DateTime.getPart(DateTime.setZone(then, settings.timeZone), "hour") >= settings.dailyHour;
  const expected = hasCome ? dayOf(then) : CalendarDate.addDays(dayOf(then), -1);
  const last = yield* read.query.dailyDays.findFirst({
    where: { endedAt: { isNotNull: true } },
    orderBy: { day: "desc" },
  });
  if (last !== undefined) return { endedAt: last.endedAt, isLate: CalendarDate.isBefore(last.day, expected) };
  // There is somebody who can sign in since wsctl was installed.
  const first = yield* read.query.admins.findFirst({ columns: { createdAt: true }, orderBy: { id: "asc" } });
  return { endedAt: null, isLate: first !== undefined && CalendarDate.isBefore(dayOf(first.createdAt), expected) };
}).pipe(Effect.withSpan("DailyHistory.state"));

const summaries = Effect.fnUntraced(function* (days: ReadonlyArray<typeof tables.dailyDays.$inferSelect>) {
  const { read } = yield* Database;
  const { dailyEntries: entries } = tables;
  const counted = yield* read
    .select({
      day: entries.day,
      task: entries.task,
      done: sql`count(*) filter (where ${entries.trouble} is null)`.mapWith(globalThis.Number),
      failed: count(entries.trouble),
    })
    .from(entries)
    .where(inArray(entries.day, Array.map(days, Struct.get("day"))))
    .groupBy(entries.day, entries.task);
  return Array.map(days, ({ compared, deleted, ...day }): DailySummary => {
    const own = Array.filter(counted, (one) => one.day === day.day);
    const extra = { compare: compared, delete: deleted };
    const counts = Array.map(DailyTask.literals, (task) => {
      const { done, failed } = Array.findFirst(own, (one) => one.task === task).pipe((found) =>
        found._tag === "Some" ? found.value : { done: 0, failed: 0 },
      );
      return { task, done: done + (task === "compare" || task === "delete" ? extra[task] : 0), failed };
    });
    return { ...day, counts: Array.filter(counts, ({ done, failed }) => done + failed > 0) };
  });
});

/** The days on which it was done, the latest first. */
export const days = Effect.fn("DailyHistory.days")(function* ({ before }: DailyFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.dailyDays.findMany({
    where: { day: after(before) },
    orderBy: { day: "desc" },
    limit: size + 1,
  });
  return pageOf(yield* summaries(found));
});

/** What a day has in numbers. */
export const summary = Effect.fn("DailyHistory.summary")(function* (day: CalendarDate.CalendarDate) {
  const { read } = yield* Database;
  const found = yield* asked(read.query.dailyDays.findFirst({ where: { day } }));
  return yield* asked(Effect.map(summaries([found]), ([only]) => only));
});

const ofEntry = {
  customer: ofName,
  invoice: { ...ofInvoice, with: { customer: ofName } },
  order: { ...ofOrder, with: { customer: ofName } },
  service: { columns: { id: true, domain: true, status: true }, with: { product: ofProduct, customer: ofName } },
  domain: { columns: { id: true, name: true, status: true }, with: { customer: ofName } },
  ticket: { columns: { id: true, number: true, subject: true, status: true }, with: { customer: ofName } },
} as const;

const entriesOf = Effect.fnUntraced(function* (
  day: CalendarDate.CalendarDate,
  { before, only, task }: DailyEntryFilter,
) {
  const { read } = yield* Database;
  return yield* read.query.dailyEntries.findMany({
    where: {
      day,
      id: after(before),
      task: given(task),
      ...(only === undefined ? {} : { trouble: { isNotNull: true } }),
    },
    columns: { id: true, task: true, trouble: true },
    with: ofEntry,
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});
type Entry = Effect.Success<ReturnType<typeof entriesOf>>[number];

const subjectOf = ({ customer, domain, invoice, order, service, ticket }: Entry): DailySubject | null => {
  if (Predicate.isNotNull(customer)) return { _tag: "Customer", customer };
  if (Predicate.isNotNull(domain)) return { _tag: "Domain", ...domain };
  if (Predicate.isNotNull(ticket)) return { _tag: "Ticket", ...ticket };
  if (Predicate.isNotNull(invoice)) {
    const { customer: owner, ...own } = invoice;
    return { _tag: "Invoice", invoice: own, customer: owner };
  }
  if (Predicate.isNotNull(order)) {
    const { customer: owner, ...own } = order;
    return { _tag: "Order", order: own, customer: owner };
  }
  if (Predicate.isNull(service)) return null;
  const { domain: name, id, product, ...own } = service;
  return { _tag: "Service", ...own, service: { id, product: product.name, domain: name } };
};

/** All that was done on a day, the latest first. */
export const day = Effect.fn("DailyHistory.day")(function* (on: CalendarDate.CalendarDate, filter: DailyEntryFilter) {
  const found = yield* entriesOf(on, filter);
  return {
    summary: yield* summary(on),
    entries: pageOf(
      Array.map(found, (entry): DailyEntry => ({
        id: entry.id,
        task: entry.task,
        trouble: entry.trouble,
        subject: subjectOf(entry),
      })),
    ),
  };
});
