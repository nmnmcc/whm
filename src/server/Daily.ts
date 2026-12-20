/**
 * The daily work: what is due is billed, charged, reminded of, suspended and
 * ended.
 *
 * The state of the records and not the calendar decides what is done. So the
 * work may run twice a day or not at all for a week; it then does what is
 * left. Its parts do not depend on each other, and a customer whose records
 * cause trouble does not stop the others.
 */
import { and, count, eq, exists, inArray, isNotNull, lt, lte, ne, type SQL, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { Array, Cause, Context, DateTime, Duration, Effect, HashMap, Number, Option, pipe, Predicate } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { DailyTask } from "#domain/DailyWork";
import type { Trouble } from "#domain/Job";
import { AuthorityName } from "#domain/Modules";
import { extensionOf } from "#domain/Text";
import { LiveDomainStatus, LiveServiceStatus } from "#domain/Vocabulary";

import * as Attachments from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as FollowUps from "./FollowUps.ts";
import * as Invoices from "./Invoices.ts";
import { askAuthorityAll, askTaxRates, charge, mailCustomer, mailStaff, provision, registrar } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Modules from "./Modules.ts";
import { audit, first, inquiry, known, Office, operation, withAccount } from "./Operation.ts";
import * as Orders from "./Orders.ts";
import * as Renewals from "./Renewals.ts";
import * as Support from "./Support.ts";
import * as TaxRules from "./TaxRules.ts";
import { troubleOf } from "./Trouble.ts";

/** The day under which it is written down what is done. */
class Day extends Context.Service<Day, CalendarDate.CalendarDate>()("wsctl/server/Daily/Day") {}

type Entry = typeof tables.dailyEntries.$inferInsert;

/** What something is done for. */
type Subject = {
  [Key in "customerId" | "domainId" | "invoiceId" | "orderId" | "serviceId" | "ticketId"]: {
    readonly [Own in Key]: NonNullable<Entry[Own]>;
  };
}["customerId" | "domainId" | "invoiceId" | "orderId" | "serviceId" | "ticketId"];

/** Writes down what was done, or why it could not be done. The last try of a day counts. */
const note = Effect.fnUntraced(function* (task: DailyTask, subject: Subject | null, trouble: Trouble | null = null) {
  const writer = yield* Writer;
  const { dailyEntries: entries } = tables;
  yield* writer
    .insert(entries)
    .values({ day: yield* Day, task, ...subject, trouble })
    .onConflictDoUpdate({
      target: [
        entries.day,
        entries.task,
        entries.customerId,
        entries.invoiceId,
        entries.orderId,
        entries.serviceId,
        entries.domainId,
        entries.ticketId,
      ],
      set: { trouble: sql`excluded.trouble` },
    });
});

/** How often something went wrong. */
type Failures = number;

/** Does something for the daily work, which goes on if that fails. */
const attempt = <A, E, R>(task: DailyTask, subject: Subject | null, effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.as<Failures>(0),
    Effect.catchCause((cause) =>
      Cause.hasInterruptsOnly(cause)
        ? Effect.interrupt
        : Effect.logError(`The daily work failed: ${task}`, cause).pipe(
            Effect.andThen(operation(note(task, subject, troubleOf(cause)))),
            Effect.catchCause((another) =>
              Effect.logError("A failure of the daily work was not written down", another),
            ),
            Effect.as<Failures>(1),
          ),
    ),
  );

/** Finds what a part of the work is for, and does it for each on its own, in an operation. */
const part = <A, E1, R1, B, E2, R2>(
  task: DailyTask,
  {
    about,
    act,
    find,
    made,
  }: {
    readonly find: Effect.Effect<ReadonlyArray<A>, E1, R1>;
    readonly about: (item: A) => Subject;
    readonly act: (item: A) => Effect.Effect<B, E2, R2>;
    /** What came of it, if that says more than what it was done for. */
    readonly made?: (result: B) => ReadonlyArray<Subject>;
  },
) =>
  Effect.gen(function* () {
    const items = yield* inquiry(find);
    const failures = yield* Effect.forEach(items, (item) => {
      const subject = about(item);
      const done = Effect.tap(act(item), (result) =>
        Effect.forEach(made === undefined ? [subject] : made(result), (each) => note(task, each), { discard: true }),
      );
      return attempt(task, subject, operation(done));
    });
    return Number.sumAll(failures);
  }).pipe(
    Effect.catchCause((cause) => attempt(task, null, Effect.failCause(cause))),
    Effect.withSpan(`Daily.${task}`),
  );

/** A part that is done for so many records at once that only their number is written down. */
const countedPart = <E, R>(task: DailyTask, column: "compared" | "deleted", change: Effect.Effect<number, E, R>) =>
  Effect.gen(function* () {
    const writer = yield* Writer;
    const { dailyDays } = tables;
    const records = yield* change;
    yield* writer
      .update(dailyDays)
      .set({ [column]: sql`${dailyDays[column]} + ${records}` })
      .where(eq(dailyDays.day, yield* Day));
  }).pipe(operation, (effect) => attempt(task, null, effect), Effect.withSpan(`Daily.${task}`));

/** A part that the rules of the operator may switch off. */
const onlyIf = <A, E, R>(
  days: (office: Office["Service"]) => number | null,
  query: (days: number, office: Office["Service"]) => Effect.Effect<ReadonlyArray<A>, E, R>,
) =>
  Effect.gen(function* () {
    const office = yield* Office;
    const set = days(office);
    return Predicate.isNull(set) ? [] : yield* query(set, office);
  });

/**
 * What is renewed today has the rates of today. If nobody can tell them, the
 * rest does not wait for that: a job goes on asking.
 */
const taxRates = attempt(
  "tax_rates",
  null,
  Effect.catchTag(TaxRules.follow, "ModuleError", () => operation(askTaxRates)),
).pipe(Effect.withSpan("Daily.tax_rates"));

const renewals = part("invoice", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const { customers, domains, serviceAddons, services } = tables;
    const last = CalendarDate.addDays(today, settings.invoiceDaysBefore);
    const having = (query: Parameters<typeof exists>[0]) =>
      read.select({ id: customers.id }).from(customers).where(exists(query));
    const isRunning = sql`${services.status} in ('active', 'suspended')`;
    return yield* having(
      read
        .select({ one: sql`1` })
        .from(services)
        .where(and(eq(services.customerId, customers.id), isRunning, lte(services.nextInvoice, last))),
    )
      .union(
        having(
          read
            .select({ one: sql`1` })
            .from(serviceAddons)
            .innerJoin(services, eq(services.id, serviceAddons.serviceId))
            .where(and(eq(services.customerId, customers.id), isRunning, lte(serviceAddons.nextInvoice, last))),
        ),
      )
      .union(
        having(
          read
            .select({ one: sql`1` })
            .from(domains)
            .where(
              and(
                eq(domains.customerId, customers.id),
                eq(domains.autoRenew, true),
                sql`${domains.status} in ('active', 'grace')`,
                lte(domains.nextInvoice, last),
              ),
            ),
        ),
      );
  }),
  about: ({ id }) => ({ customerId: id }),
  act: ({ id }) => withAccount(id)(Renewals.invoice),
  made: Array.map((invoiceId) => ({ invoiceId })),
});

/** How many of the days on which something is done about an invoice have come. Each is counted from when it is due. */
const daysReached = (
  dueOn: CalendarDate.CalendarDate,
  day: CalendarDate.CalendarDate,
  offsets: ReadonlyArray<number>,
): number => Array.countBy(offsets, (offset) => CalendarDate.addDays(dueOn, offset) <= day);

/** Tries to charge an invoice before it is due and on each day of a notice, not every day: processors count attempts. */
const charges = part("charge", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const offsets = [-settings.chargeDaysBefore, ...settings.overdueNoticeDays];
    const invoices = yield* read.query.invoices.findMany({
      columns: { id: true, customerId: true, dueOn: true, chargesTried: true },
      where: {
        status: "unpaid",
        owed: true,
        dueOn: { lte: CalendarDate.addDays(today, settings.chargeDaysBefore) },
        customer: { payMethods: true },
      },
    });
    return pipe(
      invoices,
      Array.map((invoice) => ({ ...invoice, reached: daysReached(invoice.dueOn, today, offsets) })),
      Array.filter(({ chargesTried, reached }) => reached > chargesTried),
    );
  }),
  about: ({ id }) => ({ invoiceId: id }),
  act: ({ customerId, id, reached }) =>
    withAccount(customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        yield* writer.update(tables.invoices).set({ chargesTried: reached }).where(eq(tables.invoices.id, id));
        yield* charge(id);
      }),
    ),
});

const reminders = part("remind", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const before = settings.remindDaysBefore;
    const offsets = [...(Predicate.isNull(before) ? [] : [-before]), ...settings.overdueNoticeDays];
    const invoices = yield* read.query.invoices.findMany({
      columns: { id: true, customerId: true, issuedOn: true, dueOn: true, remindersSent: true },
      where: { status: "unpaid", dueOn: { lte: CalendarDate.addDays(today, before ?? 0) } },
    });
    return pipe(
      invoices,
      Array.map(({ issuedOn, remindersSent, ...invoice }) => ({
        ...invoice,
        reached: daysReached(invoice.dueOn, today, offsets),
        // The mail with the invoice stands for the notices of the days before.
        sent: Math.max(remindersSent, daysReached(invoice.dueOn, issuedOn, offsets)),
        isOverdue: CalendarDate.isBefore(invoice.dueOn, today),
      })),
      Array.filter(({ reached, sent }) => reached > sent),
    );
  }),
  about: ({ id }) => ({ invoiceId: id }),
  act: ({ customerId, id, isOverdue, reached }) =>
    withAccount(customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const invoice = yield* Ledger.invoiceOf(id);
        if (invoice.status !== "unpaid") return;
        yield* writer.update(tables.invoices).set({ remindersSent: reached }).where(eq(tables.invoices.id, id));
        yield* mailCustomer(customerId, { _tag: isOverdue ? "InvoiceOverdue" : "InvoiceReminder", invoiceId: id });
      }),
    ),
});

const lateFees = part("late_fee", {
  find: onlyIf(
    ({ settings }) => settings.lateFee?.after ?? null,
    (after, { today }) =>
      Database.use(({ read }) =>
        read.query.invoices.findMany({
          columns: { id: true, customerId: true },
          where: {
            status: "unpaid",
            owed: true,
            lateFeeAdded: false,
            dueOn: { lt: today, lte: CalendarDate.addDays(today, -after) },
          },
        }),
      ),
  ),
  about: ({ id }) => ({ invoiceId: id }),
  act: ({ customerId, id }) => withAccount(customerId)(Invoices.addLateFee(id)),
});

const cancellations = part("end", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    return yield* read.query.cancelRequests.findMany({
      columns: { serviceId: true },
      where: {
        done: false,
        service: { status: { in: [...LiveServiceStatus.literals] } },
        OR: [{ kind: "immediate" }, { service: { OR: [{ nextDue: { isNull: true } }, { nextDue: { lte: today } }] } }],
      },
    });
  }),
  about: ({ serviceId }) => ({ serviceId }),
  act: ({ serviceId }) => provision(serviceId, "terminateRequested"),
});

const suspensions = part("suspend", {
  find: onlyIf(
    ({ settings }) => settings.suspendAfter,
    (after, { today }) =>
      Database.use(({ read }) =>
        read.query.services.findMany({
          columns: { id: true },
          where: {
            status: "active",
            nextDue: { lt: today, lte: CalendarDate.addDays(today, -after) },
            overdueExempt: false,
            customer: {
              overdueExempt: false,
              OR: [{ groupId: { isNull: true } }, { group: { overdueExempt: false } }],
            },
          },
        }),
      ),
  ),
  about: ({ id }) => ({ serviceId: id }),
  act: ({ id }) => provision(id, "suspendOverdue"),
});

const terminations = part("terminate", {
  find: onlyIf(
    ({ settings }) => settings.terminateAfter,
    (after, { today }) =>
      Effect.gen(function* () {
        const { read } = yield* Database;
        const services = yield* read.query.services.findMany({
          columns: { id: true, suspension: true },
          where: { status: "suspended", nextDue: { lt: today, lte: CalendarDate.addDays(today, -after) } },
        });
        // Staff decide about what staff have suspended.
        return Array.filter(services, ({ suspension }) => suspension?._tag === "Overdue");
      }),
  ),
  about: ({ id }) => ({ serviceId: id }),
  act: ({ id }) => provision(id, "terminateOverdue"),
});

/** Orders that nobody paid for. One of which something runs already is owed for, as a renewal is. */
const unpaidOrders = part("withdraw", {
  find: onlyIf(
    ({ settings }) => settings.cancelOrdersAfter,
    (after, { today }) =>
      Database.use(({ read }) =>
        read.query.orders.findMany({
          columns: { id: true, customerId: true },
          where: {
            status: "pending",
            invoice: { status: "unpaid", dueOn: { lte: CalendarDate.addDays(today, -after) } },
            NOT: { services: { status: { in: [...LiveServiceStatus.literals] } } },
          },
        }),
      ),
  ),
  about: ({ id }) => ({ orderId: id }),
  act: ({ customerId, id }) => withAccount(customerId)(Orders.withdraw(id, "cancelled")),
});

/** Domains whose time is over: some can still be renewed for a while. */
const expiries = part("expire", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    const tlds = yield* read.query.tlds.findMany({ columns: { tld: true, graceDays: true } });
    const grace = HashMap.fromIterable(Array.map(tlds, ({ tld, graceDays }) => [tld, graceDays] as const));
    const domains = yield* read.query.domains.findMany({
      where: { status: { in: [...LiveDomainStatus.literals] }, expiresOn: { lt: today } },
    });
    return pipe(
      domains,
      Array.filter((domain) => !Domains.awaitsRenewal(domain)),
      Array.map((domain) => {
        const days = pipe(
          extensionOf(domain.name),
          Option.flatMap((extension) => HashMap.get(grace, extension)),
          Option.getOrElse(() => 0),
        );
        const isOver = Predicate.isNull(domain.expiresOn) || CalendarDate.addDays(domain.expiresOn, days) < today;
        return { id: domain.id, customerId: domain.customerId, was: domain.status, isOver };
      }),
      Array.filter(({ isOver, was }) => isOver || was === "active"),
    );
  }),
  about: ({ id }) => ({ domainId: id }),
  act: ({ customerId, id, isOver }) =>
    withAccount(customerId)(
      Effect.gen(function* () {
        const domain = yield* Domains.domainFrom(id);
        return isOver ? yield* Domains.ended(domain, "expired") : yield* Domains.update(id, { status: "grace" });
      }),
    ),
});

/** Renewals that were paid for and did not happen. */
const missedRenewals = part("renew", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const domains = yield* read.query.domains.findMany({
      where: {
        status: { in: ["active", "grace", "expired"] },
        RAW: ({ expiresOn, nextDue }) => sql`${expiresOn} < ${nextDue}`,
      },
    });
    return Array.filter(domains, Domains.awaitsRenewal);
  }),
  about: ({ id }) => ({ domainId: id }),
  act: ({ id }) => registrar(id, "renew"),
});

const domainSyncs = countedPart(
  "compare",
  "compared",
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { now, settings } = yield* Office;
    const domains = yield* read.query.domains.findMany({
      columns: { id: true },
      where: {
        status: { in: ["pending_transfer", ...LiveDomainStatus.literals] },
        registrar: { isNotNull: true },
        OR: [
          { syncedAt: { isNull: true } },
          { syncedAt: { lt: DateTime.subtractDuration(now, Duration.hours(settings.syncDomainsEvery)) } },
        ],
      },
    });
    yield* Effect.forEach(domains, ({ id }) => registrar(id, "sync"), { discard: true });
    return domains.length;
  }),
);

/** Numbers that were confirmed long ago, or that nobody could say anything about yet. */
const taxIds = attempt(
  "tax_ids",
  null,
  Effect.gen(function* () {
    const asked = yield* Effect.filter(AuthorityName.literals, Modules.isAsked);
    yield* Effect.forEach(asked, (authority) => operation(askAuthorityAll(authority)), { discard: true });
  }),
).pipe(Effect.withSpan("Daily.tax_ids"));

const staleTickets = part("close", {
  find: onlyIf(
    ({ settings }) => settings.closeTicketsAfter,
    (after, { now }) =>
      Database.use(({ read }) =>
        read.query.tickets.findMany({
          columns: { id: true },
          where: { status: "answered", lastReplyAt: { lt: DateTime.subtractDuration(now, Duration.hours(after)) } },
        }),
      ),
  ),
  about: ({ id }) => ({ ticketId: id }),
  act: ({ id }) => Support.closeAnswered(id),
});

/** Deletes the rows of a table for which something is true, and answers how many there were. */
const deleted = Effect.fnUntraced(function* (table: PgTable, condition: SQL) {
  const writer = yield* Writer;
  const gone = writer.$with("gone").as(
    writer
      .delete(table)
      .where(condition)
      .returning({ one: sql`1`.as("one") }),
  );
  const counted = writer.with(gone).select({ rows: count() }).from(gone);
  return (yield* known(first(counted))).rows;
});

const followUps = part("follow_up", {
  find: FollowUps.due,
  about: ({ customerId }) => ({ customerId }),
  act: FollowUps.send,
});

/** Deletes what has no use any more. Only what somebody could miss is counted. */
const leftovers = countedPart(
  "delete",
  "deleted",
  Effect.gen(function* () {
    const writer = yield* Writer;
    const { now, settings, today } = yield* Office;
    const { activities, attachments, emailLogs, ticketReplies, tickets } = tables;
    const { changes, dailyDays, deliveries, failures, incomingMails, leases, moduleLogs, sessions, tokens } = tables;
    const ago = (days: number) => DateTime.subtractDuration(now, Duration.days(days));
    const old = ago(settings.keepModuleLogs);
    const ifOld = (days: number | null, table: PgTable, isOld: (than: DateTime.Utc) => SQL) =>
      Predicate.isNull(days) ? Effect.succeed(0) : deleted(table, isOld(ago(days)));
    const quietTickets = (than: DateTime.Utc) =>
      writer
        .select({ id: tickets.id })
        .from(tickets)
        .where(and(eq(tickets.status, "closed"), lt(tickets.lastReplyAt, than)));
    yield* writer.delete(changes).where(lt(changes.at, sql`now() - interval '1 day'`));
    yield* writer.delete(tokens).where(lt(tokens.expiresAt, now));
    yield* writer.delete(sessions).where(lt(sessions.expiresAt, now));
    yield* writer.delete(leases).where(lt(leases.until, sql`now()`));
    const gone = yield* Effect.all([
      deleted(moduleLogs, lt(moduleLogs.createdAt, old)),
      deleted(deliveries, lt(deliveries.createdAt, old)),
      deleted(failures, lt(failures.createdAt, old)),
      // What waits in a ticket stays until someone has decided about it.
      deleted(
        incomingMails,
        sql`${lt(incomingMails.createdAt, ago(settings.keepIncomingMails))} and ${ne(incomingMails.outcome, "held")}`,
      ),
      deleted(dailyDays, lt(dailyDays.day, CalendarDate.addDays(today, -settings.keepModuleLogs))),
      ifOld(settings.deleteActivitiesAfter, activities, (than) => lt(activities.createdAt, than)),
      ifOld(settings.deleteMailsAfter, emailLogs, (than) => lt(emailLogs.createdAt, than)),
      // What is in the directory of attachments without being in the database is removed from there.
      ifOld(settings.deleteAttachmentsAfter, attachments, (than) =>
        inArray(
          attachments.replyId,
          writer
            .select({ id: ticketReplies.id })
            .from(ticketReplies)
            .where(inArray(ticketReplies.ticketId, quietTickets(than))),
        ),
      ),
      ifOld(settings.deleteTicketsAfter, tickets, (than) => inArray(tickets.id, quietTickets(than))),
    ]);
    return Number.sumAll(gone);
  }),
);

const begin = Effect.gen(function* () {
  const writer = yield* Writer;
  const { dailyDays: days, dailyEntries: entries } = tables;
  const { now, today: day } = yield* Office;
  yield* writer
    .insert(days)
    .values({ day, beganAt: now })
    .onConflictDoUpdate({ target: days.day, set: { beganAt: now } });
  // What failed before is tried again now.
  yield* writer.delete(entries).where(and(eq(entries.day, day), isNotNull(entries.trouble)));
  return day;
});

const end = Effect.fnUntraced(function* (day: CalendarDate.CalendarDate, failures: Failures) {
  const writer = yield* Writer;
  const { dailyDays: days } = tables;
  const { now } = yield* Office;
  const before = yield* known(writer.query.dailyDays.findFirst({ where: { day } }));
  yield* writer.update(days).set({ endedAt: now }).where(eq(days.day, day));
  yield* audit({ _tag: "DailyWorkDone", day, failures });
  if (Predicate.isNull(before.endedAt)) yield* mailStaff({ _tag: "StaffSummary", day });
});

/** Does the work of a day, and answers how often something went wrong. */
export const run = Effect.gen(function* () {
  const day = yield* operation(begin);
  const failures = yield* Effect.provideService(
    // What is raised first can be charged on the same day.
    Effect.all([
      taxRates,
      renewals,
      charges,
      reminders,
      lateFees,
      cancellations,
      suspensions,
      terminations,
      unpaidOrders,
      expiries,
      missedRenewals,
      domainSyncs,
      taxIds,
      staleTickets,
      followUps,
      leftovers,
      attempt("delete", null, Attachments.sweep),
    ]),
    Day,
    day,
  );
  const total = Number.sumAll(failures);
  yield* operation(end(day, total));
  return total;
}).pipe(Effect.withSpan("Daily.run"));
