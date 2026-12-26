/** What the daily work has done each time, and when it is done again, for the staff. */
import { and, between, count, desc, eq, gte, inArray, isNull, sql, sum } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, HashMap, Number, Option, Predicate, Result, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import {
  type DailyCause,
  type DailyCount,
  type DailyDay,
  type DailyEntry,
  type DailyEntryFilter,
  type DailyFilter,
  type DailyProgress,
  type DailyReport,
  type DailyRun,
  type DailySubject,
  DailyTask,
  type DailyTaskHistory,
} from "#domain/DailyWork";
import type { CustomerId, DailyEntryId, DailyRunId, DomainId, InvoiceId, OrderId, ServiceId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import * as Lease from "./Lease.ts";
import { asked, Office } from "./Operation.ts";
import { ofInvoice, ofName, ofOrder, ofProduct, serviceName } from "./Reference.ts";

/** What whoever does the work holds alone. */
export const subject = "daily work";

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
  const last = yield* read.query.dailyRuns.findFirst({
    where: { tasks: { isNull: true }, endedAt: { isNotNull: true } },
    orderBy: { id: "desc" },
  });
  if (last !== undefined) return { endedAt: last.endedAt, isLate: CalendarDate.isBefore(last.day, expected) };
  // There is somebody who can sign in since wsctl was installed.
  const first = yield* read.query.admins.findFirst({ columns: { createdAt: true }, orderBy: { id: "asc" } });
  return { endedAt: null, isLate: first !== undefined && CalendarDate.isBefore(dayOf(first.createdAt), expected) };
}).pipe(Effect.withSpan("DailyHistory.state"));

/** Whether the work of a day was ordered because its hour had come. */
export const isOrdered = (day: CalendarDate.CalendarDate) =>
  Database.use(({ read }) =>
    read.query.dailyRuns.findFirst({ where: { day, cause: "hour" }, columns: { id: true } }),
  ).pipe(Effect.map(Predicate.isNotUndefined), Effect.orDie);

/** When all of the work begins the next time by itself. It is in the past if that is about to happen. */
const nextAt = Effect.gen(function* () {
  const { now, settings, today } = yield* Office;
  const midnight = DateTime.startOf(DateTime.setZone(now, settings.timeZone), "day");
  const hour = DateTime.setParts(midnight, { hour: settings.dailyHour });
  return (yield* isOrdered(today)) ? DateTime.add(hour, { days: 1 }) : hour;
});

/** The next times that it begins, each as whoever does it then finds the day, by the rules that hold now. */
export const times = Effect.fn("DailyHistory.times")(function* (many: number) {
  const { settings } = yield* Office;
  const next = yield* nextAt;
  return Array.makeBy(many, (index) => {
    const at = DateTime.add(next, { days: index });
    return Office.of({ settings, now: DateTime.toUtc(at), today: CalendarDate.ofInstant(at) });
  });
});

const keyOf = ({ runId, task }: { readonly runId: DailyRunId; readonly task: DailyTask }) => `${runId} ${task}`;

/** How the tasks of some runs went, as far as they are over. */
const tallied = Effect.fnUntraced(function* (ids: ReadonlyArray<DailyRunId>) {
  const { read } = yield* Database;
  const { dailyEntries: entries, dailyResults: results } = tables;
  const noted = yield* read
    .select({
      runId: entries.runId,
      task: entries.task,
      done: sql`count(*) filter (where ${entries.trouble} is null)`.mapWith(globalThis.Number),
      failed: count(entries.trouble),
    })
    .from(entries)
    .where(inArray(entries.runId, [...ids]))
    .groupBy(entries.runId, entries.task);
  const over = yield* read
    .select()
    .from(results)
    .where(inArray(results.runId, [...ids]));
  const notedBy = HashMap.fromIterable(Array.map(noted, (one) => [keyOf(one), one]));
  return Array.map(over, ({ counted, took, ...result }) => {
    const { done, failed } = Option.getOrElse(HashMap.get(notedBy, keyOf(result)), () => ({ done: 0, failed: 0 }));
    return { ...result, done: done + counted, failed, took: Duration.millis(took) };
  });
});
type Tally = Effect.Success<ReturnType<typeof tallied>>[number];

/** Those of one run, in the order in which they are done. */
const countsOf = (tallies: ReadonlyArray<Tally>, id: DailyRunId): ReadonlyArray<DailyCount> => {
  const own = Array.filter(tallies, ({ runId }) => runId === id);
  return Array.filterMap(DailyTask.literals, (task) =>
    Result.map(
      Result.fromOption(
        Array.findFirst(own, (one) => one.task === task),
        () => undefined,
      ),
      ({ done, failed, heldBack, took }) => ({ task, done, failed, heldBack, took }),
    ),
  );
};

/** How each task went the last time, and when all of the work is done again. */
export const lastly = Effect.gen(function* () {
  const { read } = yield* Database;
  const { dailyResults: results } = tables;
  const latest = yield* read
    .selectDistinctOn([results.task], { task: results.task, runId: results.runId })
    .from(results)
    .orderBy(results.task, desc(results.runId));
  const tallies = yield* tallied(Array.dedupe(Array.map(latest, Struct.get("runId"))));
  return {
    nextAt: DateTime.toUtc(yield* nextAt),
    of: (task: DailyTask) =>
      Option.flatMap(
        Array.findFirst(latest, (one) => one.task === task),
        ({ runId }) => Array.findFirst(tallies, (one) => one.runId === runId && one.task === task),
      ),
  };
}).pipe(Effect.withSpan("DailyHistory.lastly"));

/** One at a time is worked on, which is the last that was begun, as long as somebody holds the lease. */
const ofRun = {
  with: { admin: { columns: { name: true } } },
  extras: {
    isUnderWay: ({ beganAt }: Pick<typeof tables.dailyRuns, "beganAt">) => {
      const { dailyRuns: all } = tables;
      return sql<boolean>`${Lease.isTaken(subject)} and ${beganAt} is not distinct from (select max(${all.beganAt}) from ${all})`;
    },
  },
} as const;

type Found = typeof tables.dailyRuns.$inferSelect & {
  readonly admin: { readonly name: string } | null;
  readonly isUnderWay: boolean;
};

const causeOf = ({ admin, cause, program }: Found): DailyCause =>
  cause === "staff"
    ? { _tag: "Staff", name: admin?.name ?? null, program }
    : { _tag: cause === "hour" ? "Hour" : "Command" };

/** What has begun and not ended, and nobody works on now, was broken off. */
const progressOf = ({ beganAt, endedAt, isUnderWay }: Found): DailyProgress => {
  if (beganAt === null) return "waiting";
  if (endedAt !== null && !DateTime.isLessThan(endedAt, beganAt)) return "over";
  return isUnderWay ? "under_way" : "broken_off";
};

const runOf = (found: Found, counts: ReadonlyArray<DailyCount>): DailyRun => ({
  id: found.id,
  day: found.day,
  tasks: found.tasks,
  cause: causeOf(found),
  orderedAt: found.orderedAt,
  progress: progressOf(found),
  beganAt: found.beganAt,
  endedAt: found.endedAt,
  done: Number.sumAll(Array.map(counts, Struct.get("done"))),
  failed: Number.sumAll(Array.map(counts, Struct.get("failed"))),
});

/** Each time that it was done or ordered, the latest first. */
export const runs = Effect.fn("DailyHistory.runs")(function* ({ before }: DailyFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.dailyRuns.findMany({
    ...ofRun,
    where: { id: after(before) },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  const tallies = yield* tallied(Array.map(found, Struct.get("id")));
  return pageOf(Array.map(found, (one) => runOf(one, countsOf(tallies, one.id))));
});

/** How many days are told of one by one. */
const lately = 30;

/** How all of the work went on each of the last days, the oldest first. */
export const days = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const from = CalendarDate.addDays(today, 1 - lately);
  const found = yield* read.query.dailyRuns.findMany({
    ...ofRun,
    where: { tasks: { isNull: true }, day: { gte: from } },
    orderBy: { id: "desc" },
  });
  const all = Array.makeBy(lately, (index) => {
    const day = CalendarDate.addDays(from, index);
    return { day, last: Array.findFirst(found, (one) => one.day === day) };
  });
  const tallies = yield* tallied(Array.map(Array.getSomes(Array.map(all, Struct.get("last"))), Struct.get("id")));
  return Array.map(all, ({ day, last }): DailyDay => ({
    day,
    run: Option.getOrNull(
      Option.map(last, (one) => {
        const counts = countsOf(tallies, one.id);
        const { failed, id, progress } = runOf(one, counts);
        return { id, failed, progress, heldBack: Array.countBy(counts, ({ heldBack }) => heldBack !== null) };
      }),
    ),
  }));
}).pipe(Effect.withSpan("DailyHistory.days"));

/** Each time that all of the work was done since a moment, the latest first, and how long it took. */
export const ended = Effect.fn("DailyHistory.ended")(function* (since: DateTime.Utc) {
  const { read } = yield* Database;
  const found = yield* read.query.dailyRuns.findMany({
    ...ofRun,
    where: { tasks: { isNull: true }, endedAt: { gt: since } },
    orderBy: { id: "desc" },
    limit: size,
  });
  const tallies = yield* tallied(Array.map(found, Struct.get("id")));
  return Array.flatMap(found, (run) => {
    const counts = countsOf(tallies, run.id);
    const took = Array.reduce(counts, Duration.zero, (all, one) => Duration.sum(all, one.took));
    return run.endedAt === null ? [] : [{ run: runOf(run, counts), took, endedAt: run.endedAt }];
  });
});

/** One time in numbers. */
export const summary = Effect.fn("DailyHistory.summary")(function* (id: DailyRunId) {
  const { read } = yield* Database;
  const found = yield* asked(read.query.dailyRuns.findFirst({ ...ofRun, where: { id } }));
  const counts = countsOf(yield* tallied([id]), id);
  return { run: runOf(found, counts), counts };
});

/** The same for the last time that all of the work was begun, if it ever was. */
export const latest = Effect.gen(function* () {
  const { read } = yield* Database;
  const last = yield* read.query.dailyRuns.findFirst({
    where: { tasks: { isNull: true }, beganAt: { isNotNull: true } },
    orderBy: { id: "desc" },
    columns: { id: true },
  });
  return last === undefined ? null : yield* summary(last.id);
}).pipe(Effect.withSpan("DailyHistory.latest"));

/** The day whose work was done one time. */
export const dayOf = (id: DailyRunId) =>
  Effect.map(
    asked(Database.use(({ read }) => read.query.dailyRuns.findFirst({ where: { id }, columns: { day: true } }))),
    ({ day }) => day,
  );

/** Finds the records for which something is done, with what is told of them. */
const ofSubject = {
  customer: ofName,
  invoice: { ...ofInvoice, with: { customer: ofName } },
  order: { ...ofOrder, with: { customer: ofName } },
  service: {
    columns: { id: true, domain: true, custom: true, status: true },
    with: { product: ofProduct, customer: ofName },
  },
  domain: { columns: { id: true, name: true, status: true }, with: { customer: ofName } },
} as const;

const ofEntry = { columns: { id: true, runId: true, task: true, trouble: true }, with: ofSubject } as const;

const entriesOf = Effect.fnUntraced(function* (runId: DailyRunId, { before, only, task }: DailyEntryFilter) {
  const { read } = yield* Database;
  return yield* read.query.dailyEntries.findMany({
    ...ofEntry,
    where: {
      runId,
      id: after(before),
      task: given(task),
      ...(only === undefined ? {} : { trouble: { isNotNull: true } }),
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});
type Entry = Effect.Success<ReturnType<typeof entriesOf>>[number];

type Subjects = Pick<Entry, keyof typeof ofSubject>;
/** What was done for records on some days: how often a task was in each run, and for which record if it was one. */
export const byDay = Effect.fn("DailyHistory.byDay")(function* ({
  from,
  to,
}: {
  readonly from: CalendarDate.CalendarDate;
  readonly to: CalendarDate.CalendarDate;
}) {
  const { read } = yield* Database;
  const { dailyEntries, dailyRuns } = tables;
  const found = yield* read
    .select({
      day: dailyRuns.day,
      runId: dailyRuns.id,
      orderedAt: dailyRuns.orderedAt,
      beganAt: dailyRuns.beganAt,
      task: dailyEntries.task,
      count: count(),
      first: sql<DailyEntryId>`(array_agg(${dailyEntries.id}))[1]`,
    })
    .from(dailyEntries)
    .innerJoin(dailyRuns, eq(dailyRuns.id, dailyEntries.runId))
    .where(and(between(dailyRuns.day, from, to), isNull(dailyEntries.trouble)))
    .groupBy(dailyRuns.id, dailyEntries.task);
  const single = yield* read.query.dailyEntries.findMany({
    ...ofEntry,
    where: { id: { in: Array.flatMap(found, (one) => (one.count === 1 ? [one.first] : [])) } },
  });
  const subjects = HashMap.fromIterable(Array.map(single, (one) => [one.id, subjectOf(one)] as const));
  return Array.map(found, ({ beganAt, first, orderedAt, ...one }) => ({
    ...one,
    at: beganAt ?? orderedAt,
    subject: Option.getOrNull(HashMap.get(subjects, first)),
  }));
});

const none: Subjects = { customer: null, invoice: null, order: null, service: null, domain: null };

const subjectOf = ({ customer, domain, invoice, order, service }: Subjects): DailySubject | null => {
  if (Predicate.isNotNull(customer)) return { _tag: "Customer", customer };
  if (Predicate.isNotNull(domain)) return { _tag: "Domain", ...domain };
  if (Predicate.isNotNull(invoice)) {
    const { customer: owner, ...own } = invoice;
    return { _tag: "Invoice", invoice: own, customer: owner };
  }
  if (Predicate.isNotNull(order)) {
    const { customer: owner, ...own } = order;
    return { _tag: "Order", order: own, customer: owner };
  }
  if (Predicate.isNull(service)) return null;
  const { custom, domain: host, id, product, ...own } = service;
  return { _tag: "Service", ...own, service: serviceName({ custom, domain: host, id, product }) };
};

/** One go at a task for a record, or at all of the task. */
interface Try {
  readonly task: DailyTask;
  /** The record, and the customer for whom an invoice was made, as nobody has that yet while it fails. Nothing, if it is all of the task. */
  readonly about: ReadonlyArray<string>;
  readonly isDone: boolean;
  readonly run: Found;
}

const aboutOf = ({ customer, domain, invoice, order, service }: Subjects): string | null =>
  (customer ?? domain ?? invoice ?? order ?? service)?.id ?? null;

const namesOf = ({
  customerId,
  domainId,
  invoice,
  invoiceId,
  orderId,
  serviceId,
}: Pick<typeof tables.dailyEntries.$inferSelect, "customerId" | "domainId" | "invoiceId" | "orderId" | "serviceId"> & {
  readonly invoice: { readonly customerId: string } | null;
}): ReadonlyArray<string> =>
  Array.filter([customerId, domainId, invoiceId, orderId, serviceId, invoice?.customerId], Predicate.isNotNullish);

/** What was tried again after a run of what had failed in it. If a task failed as a whole, that is any other time that it was done. */
const triedAgain = Effect.fnUntraced(function* (runId: DailyRunId, failed: ReadonlyArray<Entry>) {
  const { read } = yield* Database;
  const tasks = Array.dedupe(Array.map(failed, Struct.get("task")));
  if (Array.isReadonlyArrayEmpty(tasks)) return [];
  const since = { runId: { gt: runId }, task: { in: tasks } };
  const idsOf = <Id>(of: (entry: Entry) => { readonly id: Id } | null) =>
    Array.dedupe(Array.map(Array.getSomes(Array.map(failed, (entry) => Option.fromNullOr(of(entry)))), ({ id }) => id));
  const entries = yield* read.query.dailyEntries.findMany({
    where: {
      ...since,
      OR: [
        { customerId: { in: idsOf(Struct.get("customer")) } },
        { domainId: { in: idsOf(Struct.get("domain")) } },
        { invoiceId: { in: idsOf(Struct.get("invoice")) } },
        { invoice: { customerId: { in: idsOf(Struct.get("customer")) } } },
        { orderId: { in: idsOf(Struct.get("order")) } },
        { serviceId: { in: idsOf(Struct.get("service")) } },
        { trouble: { isNotNull: true } },
      ],
    },
    with: { run: ofRun, invoice: { columns: { customerId: true } } },
    orderBy: { id: "asc" },
  });
  const results = yield* read.query.dailyResults.findMany({
    where: { ...since, heldBack: { isNull: true } },
    with: { run: ofRun },
    orderBy: { runId: "asc" },
  });
  return [
    ...Array.map(entries, ({ run, task, trouble, ...record }): Try => ({
      task,
      run,
      about: namesOf(record),
      isDone: trouble === null,
    })),
    // All of a task was done if no trouble of it is about nothing.
    ...Array.map(results, ({ run, task }): Try => ({
      task,
      run,
      about: [],
      isDone: !Array.some(
        entries,
        (one) => one.runId === run.id && one.task === task && Array.isReadonlyArrayEmpty(namesOf(one)),
      ),
    })),
  ];
});

const entryOf = (entry: Entry, tries: ReadonlyArray<Try>): DailyEntry => {
  const record = aboutOf(entry);
  const later = Array.filter(
    tries,
    ({ about, task }) =>
      task === entry.task && (record === null ? Array.isReadonlyArrayEmpty(about) : Array.contains(about, record)),
  );
  return {
    id: entry.id,
    task: entry.task,
    trouble: entry.trouble,
    subject: subjectOf(entry),
    later:
      entry.trouble === null
        ? null
        : Option.getOrNull(
            Option.map(Array.last(later), ({ isDone, run }) => ({
              tries: later.length,
              lastAt: run.orderedAt,
              cause: causeOf(run),
              isDone,
            })),
          ),
  };
};

/** One time that it was done, with what was done for whom, the latest first. */
export const report = Effect.fn("DailyHistory.report")(function* (id: DailyRunId, filter: DailyEntryFilter) {
  const found = yield* entriesOf(id, filter);
  const tries = yield* triedAgain(
    id,
    Array.filter(found, ({ trouble }) => trouble !== null),
  );
  return {
    ...(yield* summary(id)),
    entries: pageOf(Array.map(found, (entry) => entryOf(entry, tries))),
  } satisfies DailyReport;
});

const weeks = 12;
const week = 7;
/** How many of the last records are told of a task. */
const shown = 10;

/** What a task did in the last weeks, and for whom the last times. */
export const taskHistory = Effect.fn("DailyHistory.taskHistory")(function* (task: DailyTask) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { dailyEntries: entries, dailyResults: results, dailyRuns: all } = tables;
  const from = CalendarDate.addDays(today, 1 - weeks * week);
  const isLate = (own: typeof entries.runId | typeof results.runId, of: typeof entries.task | typeof results.task) =>
    and(eq(own, all.id), eq(of, task), gte(all.day, from));
  const noted = yield* read
    .select({ day: all.day, done: count() })
    .from(entries)
    .innerJoin(all, isLate(entries.runId, entries.task))
    .where(isNull(entries.trouble))
    .groupBy(all.day);
  const counted = yield* read
    .select({ day: all.day, done: sum(results.counted).mapWith(globalThis.Number) })
    .from(results)
    .innerJoin(all, isLate(results.runId, results.task))
    .groupBy(all.day);
  const each = [...noted, ...counted];
  const found = yield* read.query.dailyEntries.findMany({
    ...ofEntry,
    where: { task },
    with: { ...ofSubject, run: { columns: { day: true } } },
    orderBy: { id: "desc" },
    limit: shown,
  });
  return {
    weeks: Array.makeBy(weeks, (index) => {
      const first = CalendarDate.addDays(from, index * week);
      const next = CalendarDate.addDays(first, week);
      return {
        from: first,
        done: Number.sumAll(
          Array.map(
            Array.filter(each, ({ day }) => day >= first && day < next),
            ({ done }) => done ?? 0,
          ),
        ),
      };
    }),
    entries: Array.map(found, ({ run, ...entry }) => ({ ...entryOf(entry, []), runId: entry.runId, day: run.day })),
  } satisfies DailyTaskHistory;
});

/** A record for which something is done. */
export type Subject =
  | { readonly customerId: CustomerId }
  | { readonly invoiceId: InvoiceId }
  | { readonly orderId: OrderId }
  | { readonly serviceId: ServiceId }
  | { readonly domainId: DomainId };

/** The ID of the record, of which no other record of any kind has the same. */
export const idOf = (one: Subject): string => {
  if ("customerId" in one) return one.customerId;
  if ("invoiceId" in one) return one.invoiceId;
  if ("orderId" in one) return one.orderId;
  return "serviceId" in one ? one.serviceId : one.domainId;
};

/** What records are now for which something is to be done. Answers for each of them, or with nothing if it is gone. */
export const named = Effect.fn("DailyHistory.named")(function* (subjects: ReadonlyArray<Subject>) {
  const { query } = (yield* Database).read;
  const customers = Array.flatMap(subjects, (one) => ("customerId" in one ? [one.customerId] : []));
  const invoices = Array.flatMap(subjects, (one) => ("invoiceId" in one ? [one.invoiceId] : []));
  const orders = Array.flatMap(subjects, (one) => ("orderId" in one ? [one.orderId] : []));
  const services = Array.flatMap(subjects, (one) => ("serviceId" in one ? [one.serviceId] : []));
  const domains = Array.flatMap(subjects, (one) => ("domainId" in one ? [one.domainId] : []));
  const found: ReadonlyArray<readonly [id: string, Partial<Subjects>]> = [
    ...Array.map(
      yield* query.customers.findMany({ ...ofSubject.customer, where: { id: { in: customers } } }),
      (customer) => [customer.id, { customer }] as const,
    ),
    ...Array.map(
      yield* query.invoices.findMany({ ...ofSubject.invoice, where: { id: { in: invoices } } }),
      (invoice) => [invoice.id, { invoice }] as const,
    ),
    ...Array.map(
      yield* query.orders.findMany({ ...ofSubject.order, where: { id: { in: orders } } }),
      (order) => [order.id, { order }] as const,
    ),
    ...Array.map(
      yield* query.services.findMany({ ...ofSubject.service, where: { id: { in: services } } }),
      (service) => [service.id, { service }] as const,
    ),
    ...Array.map(
      yield* query.domains.findMany({ ...ofSubject.domain, where: { id: { in: domains } } }),
      (domain) => [domain.id, { domain }] as const,
    ),
  ];
  const known = HashMap.fromIterable(found);
  return (one: Subject): Option.Option<DailySubject> =>
    Option.flatMap(HashMap.get(known, idOf(one)), (record) => Option.fromNullOr(subjectOf({ ...none, ...record })));
});
