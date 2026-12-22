/**
 * The daily work: what is due is billed, charged, reminded of, suspended and
 * ended.
 *
 * The state of the records and not the calendar decides what is done. So the
 * work may run twice a day or not at all for a week; it then does what is
 * left. Its parts do not depend on each other, and a customer whose records
 * cause trouble does not stop the others. What was done, and what could not
 * be, is written down under the day.
 */
import { and, count, eq, exists, inArray, isNotNull, lt, lte, ne, or, type SQL, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import {
  Array,
  Cause,
  Context,
  DateTime,
  Duration,
  Effect,
  Number,
  Order,
  pipe,
  Predicate,
  Result,
  String,
} from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { Recurring } from "#domain/Cycle";
import type { DailyTask } from "#domain/DailyWork";
import type { Trouble } from "#domain/Job";
import type { Month } from "#domain/Payments";
import type { Settings } from "#domain/Settings";
import { BilledServiceStatus, LiveDomainStatus, LiveServiceStatus, RunningServiceStatus } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import * as Affiliates from "./Affiliates.ts";
import * as Backups from "./Backups.ts";
import * as Billables from "./Billables.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as DomainExtras from "./DomainExtras.ts";
import * as Domains from "./Domains.ts";
import * as Erasure from "./Erasure.ts";
import * as Findings from "./Findings.ts";
import * as FollowUps from "./FollowUps.ts";
import * as Holds from "./Holds.ts";
import * as Hosted from "./Hosted.ts";
import * as Invoices from "./Invoices.ts";
import {
  askAuthorityAll,
  askTaxRates,
  askUsage,
  charge,
  mailCustomer,
  mailStaff,
  provision,
  registrar,
} from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Modules from "./Modules.ts";
import { audit, first, inquiry, known, Office, operation, withAccount } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import * as Premiums from "./Premiums.ts";
import * as Renewals from "./Renewals.ts";
import * as Stores from "./stores/Stores.ts";
import * as TaxRules from "./TaxRules.ts";
import { troubleOf } from "./Trouble.ts";
import * as Users from "./Users.ts";
import * as Withdrawals from "./Withdrawals.ts";

/** The day under which it is written down what is done. */
class Day extends Context.Service<Day, CalendarDate.CalendarDate>()("wsctl/server/Daily/Day") {}

type Entry = typeof tables.dailyEntries.$inferInsert;

/** What something is done for. */
type Subject = {
  [Key in "customerId" | "domainId" | "invoiceId" | "orderId" | "serviceId"]: {
    readonly [Own in Key]: NonNullable<Entry[Own]>;
  };
}["customerId" | "domainId" | "invoiceId" | "orderId" | "serviceId"];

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

/** Finds what a part of the work is for, and does it for each on its own. */
const forEach = <A, E1, R1, E2, R2>(
  task: DailyTask,
  find: Effect.Effect<ReadonlyArray<A>, E1, R1>,
  work: (item: A) => readonly [Subject, Effect.Effect<unknown, E2, R2>],
) =>
  Effect.gen(function* () {
    const items = yield* inquiry(find);
    const failures = yield* Effect.forEach(items, (item) => attempt(task, ...work(item)));
    return Number.sumAll(failures);
  }).pipe(
    Effect.catchCause((cause) => attempt(task, null, Effect.failCause(cause))),
    Effect.withSpan(`Daily.${task}`),
  );

/** A part whose work for each is one operation, which notes what it was done for. */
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
  forEach(task, find, (item) => {
    const subject = about(item);
    const noted = (result: B) =>
      Effect.forEach(made === undefined ? [subject] : made(result), (each) => note(task, each), { discard: true });
    return [subject, operation(Effect.flatMap(act(item), noted))];
  });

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

/** What is renewed today in another currency costs what the rates of today make of it. */
const exchangeRates = attempt("exchange_rates", null, Currencies.takeDaily).pipe(
  Effect.withSpan("Daily.exchange_rates"),
);

const renewals = part("invoice", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { billables, customers, domains, services } = tables;
    const { today } = yield* Office;
    const last = yield* Renewals.horizon;
    const begins = ({ cycle, nextInvoice }: typeof services) =>
      or(...Array.map(Recurring.literals, (each) => and(eq(cycle, each), lte(nextInvoice, last(each)))));
    const having = (query: Parameters<typeof exists>[0]) =>
      read.select({ id: customers.id }).from(customers).where(exists(query));
    const isRunning = sql`${services.status} in ('active', 'suspended')`;
    return yield* having(
      read
        .select({ one: sql`1` })
        .from(services)
        .where(and(eq(services.customerId, customers.id), isRunning, begins(services))),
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
                lte(domains.nextInvoice, last("domains")),
              ),
            ),
        ),
      )
      .union(
        having(
          read
            .select({ one: sql`1` })
            .from(billables)
            .where(and(eq(billables.customerId, customers.id), Billables.isDue(billables, today))),
        ),
      );
  }),
  about: ({ id }) => ({ customerId: id }),
  act: ({ id }) => withAccount(id)(Renewals.invoice),
  made: Array.map(({ id }) => ({ invoiceId: id })),
});

/** What premium names cost follows the margin and the rates of the day, before anything is billed for them. */
const premiumPrices = part("reprice", {
  find: Database.use(({ read }) =>
    read.query.domains.findMany({
      columns: { id: true, customerId: true, premium: true },
      where: { premium: { isNotNull: true }, status: { in: [...LiveDomainStatus.literals] } },
    }),
  ),
  about: ({ id }) => ({ domainId: id }),
  act: ({ customerId, ...domain }) => withAccount(customerId)(Premiums.reprice(domain)),
});

/** How many of the days on which something is done about an invoice have come. Each is counted from when it is due. */
const daysReached = (
  dueOn: CalendarDate.CalendarDate,
  day: CalendarDate.CalendarDate,
  offsets: ReadonlyArray<number>,
): number => Array.countBy(offsets, (offset) => CalendarDate.addDays(dueOn, offset) <= day);

/** Invoices about which something is done when they are not paid in time. */
const pursued = { status: "unpaid", hold: { isNull: true } } as const;

/** Payments that were waited for long enough. */
const missingPayments = part("lapse", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    const waiting = yield* read.query.invoices.findMany({
      columns: { id: true, customerId: true, hold: true },
      where: { status: "unpaid", hold: { isNotNull: true } },
    });
    return Array.filter(waiting, ({ hold }) => hold?._tag === "Payment" && hold.until < today);
  }),
  about: ({ id }) => ({ invoiceId: id }),
  act: ({ customerId, id }) => withAccount(customerId)(Holds.lapse(id)),
});

/** The days on which an invoice is charged, counted from when it is due. Processors count declined tries. */
const chargeDays = ({ chargeAgain, chargeDaysBefore }: Settings): ReadonlyArray<number> => [
  -chargeDaysBefore,
  ...(chargeAgain === null
    ? []
    : Array.makeBy(chargeAgain.times, (index) => (index + 1) * chargeAgain.every - chargeDaysBefore)),
];

/**
 * Charges an invoice on its days with what is kept for its way to pay. If
 * nothing is kept for a way in which something could be, the customer learns
 * it at the first try. The notices about the invoice follow anyway.
 */
const charges = part("charge", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const offsets = chargeDays(settings);
    const keepers = yield* Payments.keepers;
    const kept = { customer: { payMethods: true, chargeExempt: false } };
    const invoices = yield* read.query.invoices.findMany({
      columns: { id: true, customerId: true, dueOn: true, chargesTried: true, gateway: true },
      where: {
        ...pursued,
        owed: true,
        dueOn: { lte: CalendarDate.addDays(today, settings.chargeDaysBefore) },
        customer: { chargeExempt: false },
        ...(Array.isReadonlyArrayNonEmpty(keepers) ? { OR: [kept, { gateway: { in: [...keepers] } }] } : kept),
      },
    });
    return pipe(
      invoices,
      Array.map((invoice) => ({
        ...invoice,
        reached: daysReached(invoice.dueOn, today, offsets),
        canKeep: invoice.gateway !== null && Array.contains(keepers, invoice.gateway),
      })),
      Array.filter(({ chargesTried, reached }) => reached > chargesTried),
    );
  }),
  about: ({ id }) => ({ invoiceId: id }),
  act: ({ canKeep, chargesTried, customerId, gateway, id, reached }) =>
    withAccount(customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        yield* writer.update(tables.invoices).set({ chargesTried: reached }).where(eq(tables.invoices.id, id));
        const method = yield* Payments.methodFor(customerId, gateway);
        if (method !== undefined) yield* charge(id);
        else if (canKeep && chargesTried === 0) {
          yield* mailCustomer(customerId, { _tag: "ChargeImpossible", payableId: id });
        }
      }),
    ),
});

/** The month of a day, as a payment method names its last one. */
const monthOf = (day: CalendarDate.CalendarDate): Month => String.slice(0, 7)(day);

/** Tells the customers whose card ends this month, from the day that the operator chose. */
const endingMethods = part("warn_card", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const day = settings.endingNoticeDay;
    if (day === null || CalendarDate.dayOfMonth(today) < day) return [];
    return yield* read.query.payMethods.findMany({
      columns: { id: true, customerId: true },
      where: { expires: monthOf(today), endingTold: false },
    });
  }),
  about: ({ customerId }) => ({ customerId }),
  act: ({ customerId, id }) =>
    withAccount(customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        yield* writer.update(tables.payMethods).set({ endingTold: true }).where(eq(tables.payMethods.id, id));
        yield* mailCustomer(customerId, { _tag: "PayMethodEnding", payMethodId: id });
      }),
    ),
});

/**
 * Forgets the cards whose last month has passed, unless the operator keeps them. Forgetting is an operation of its
 * own, as it tells the processor once it is done, so it is noted after it.
 */
const endedMethods = forEach(
  "forget_card",
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    if (settings.keepExpiredMethods) return [];
    return yield* read.query.payMethods.findMany({
      columns: { id: true, customerId: true },
      where: { expires: { lt: monthOf(today) } },
    });
  }),
  ({ customerId, id }) => [
    { customerId },
    Effect.andThen(Payments.forget(customerId, id), operation(note("forget_card", { customerId }))),
  ],
);

const reminders = part("remind", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const before = settings.remindDaysBefore;
    const offsets = [...(Predicate.isNull(before) ? [] : [-before]), ...settings.overdueNoticeDays];
    const invoices = yield* read.query.invoices.findMany({
      columns: { id: true, customerId: true, issuedOn: true, dueOn: true, remindersSent: true },
      where: {
        ...pursued,
        dueOn: { lte: CalendarDate.addDays(today, before ?? 0) },
        OR: [{ dueOn: { gte: today } }, { customer: { noticeExempt: false } }],
      },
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
        if (invoice.status !== "unpaid" || Predicate.isNotNull(invoice.hold)) return;
        const notice = invoice.overdueNotices + 1;
        yield* writer
          .update(tables.invoices)
          .set({ remindersSent: reached, ...(isOverdue ? { overdueNotices: notice } : {}) })
          .where(eq(tables.invoices.id, id));
        yield* mailCustomer(
          customerId,
          isOverdue ? { _tag: "InvoiceOverdue", invoiceId: id, notice } : { _tag: "InvoiceReminder", invoiceId: id },
        );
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
            ...pursued,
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

/**
 * Invoices for which nothing was paid for long. One for something that goes
 * on is settled in another way: that is paid for, or it ends, and the invoice
 * with it.
 */
const unpaidInvoices = part("give_up", {
  find: onlyIf(
    ({ settings }) => settings.cancelInvoicesAfter,
    (after, { today }) =>
      Database.use(({ read }) =>
        read.query.invoices.findMany({
          columns: { id: true, customerId: true },
          where: {
            ...pursued,
            paid: Amount.zero,
            credit: Amount.zero,
            dueOn: { lt: today, lte: CalendarDate.addDays(today, -after) },
            NOT: {
              items: {
                standing: "billed",
                OR: [
                  { serviceId: { isNotNull: true } },
                  { domainId: { isNotNull: true } },
                  { upgradeId: { isNotNull: true } },
                ],
              },
            },
          },
        }),
      ),
  ),
  about: ({ id }) => ({ invoiceId: id }),
  act: ({ customerId, id }) => withAccount(customerId)(Invoices.giveUp(id)),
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

/** Ends the services whose last day has come. */
const endings = part("last_day", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    return yield* read.query.services.findMany({
      columns: { id: true },
      where: { status: { in: [...LiveServiceStatus.literals] }, endsOn: { lte: today } },
    });
  }),
  about: ({ id }) => ({ serviceId: id }),
  act: ({ id }) => provision(id, "terminateOnDay"),
});

const suspensions = part("suspend", {
  find: onlyIf(
    ({ settings }) => settings.suspendAfter,
    (after, { today }) => {
      const isLate = {
        status: { in: [...BilledServiceStatus.literals] },
        nextDue: { lt: today, lte: CalendarDate.addDays(today, -after) },
        overdueExempt: false,
        OR: [{ spareUntil: { isNull: true } } as const, { spareUntil: { lt: today } } as const],
      };
      return Database.use(({ read }) =>
        read.query.services.findMany({
          columns: { id: true },
          where: {
            status: { in: [...RunningServiceStatus.literals] },
            OR: [
              isLate,
              // It does not run without these add-ons.
              { addons: { ...isLate, product: { suspendsParent: true } } },
            ],
            customer: {
              overdueExempt: false,
              OR: [{ groupId: { isNull: true } }, { group: { overdueExempt: false } }],
            },
          },
        }),
      );
    },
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
            invoice: { ...pursued, dueOn: { lte: CalendarDate.addDays(today, -after) } },
            NOT: { services: { status: { in: [...LiveServiceStatus.literals] } } },
          },
        }),
      ),
  ),
  about: ({ id }) => ({ orderId: id }),
  act: ({ customerId, id }) =>
    withAccount(customerId)(Withdrawals.withdraw(id, { as: "cancelled", endsRunning: false })),
});

/** Domains whose time is over: some can still be renewed for a while. */
const expiries = part("expire", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    const domains = yield* read.query.domains.findMany({
      where: { status: { in: [...LiveDomainStatus.literals] }, expiresOn: { lt: today } },
    });
    return Array.filter(domains, (domain) => !Domains.awaitsRenewal(domain));
  }),
  about: ({ id }) => ({ domainId: id }),
  act: ({ customerId, id }) => withAccount(customerId)(Renewals.expire(id)),
});

const extraEnds = part("extra_end", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    return yield* read.query.domainExtras.findMany({
      where: { status: "active", endsOn: { lte: today } },
      with: { domain: { columns: { customerId: true } } },
    });
  }),
  about: ({ domainId }) => ({ domainId }),
  act: ({ domain, domainId, id }) => withAccount(domain.customerId)(DomainExtras.over(domainId, id)),
});

/**
 * Notices before and after a domain expires, each on its day. If the work was
 * not done for some days, only the latest notice that is due then is sent.
 */
const expiryNotices = part("notice", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const offsets = [...Array.map(settings.domainNoticesBefore, (days) => 0 - days), ...settings.domainNoticesAfter];
    const earliest = Array.reduce(offsets, 0, Math.min);
    const domains = yield* read.query.domains.findMany({
      columns: { id: true, customerId: true, expiresOn: true },
      where: {
        status: { in: [...LiveDomainStatus.literals] },
        expiresOn: { lte: CalendarDate.addDays(today, -earliest) },
      },
      with: { notices: { columns: { expiresOn: true, days: true } } },
    });
    return pipe(
      domains,
      Array.filterMap(({ expiresOn, notices, ...domain }) => {
        if (Predicate.isNull(expiresOn)) return Result.failVoid;
        const told = Array.filter(notices, (notice) => notice.expiresOn === expiresOn);
        return pipe(
          offsets,
          Array.filter((days) => CalendarDate.addDays(expiresOn, days) <= today),
          Array.match({
            onEmpty: () => Result.failVoid,
            onNonEmpty: (reached) => {
              const days = Array.max(reached, Order.Number);
              return Array.every(told, (notice) => notice.days < days)
                ? Result.succeed({ ...domain, expiresOn, days })
                : Result.failVoid;
            },
          }),
        );
      }),
    );
  }),
  about: ({ id }) => ({ domainId: id }),
  act: ({ days, expiresOn, ...domain }) =>
    withAccount(domain.customerId)(
      Effect.gen(function* () {
        const { today } = yield* Office;
        const message = CalendarDate.isBefore(expiresOn, today) ? "DomainExpired" : "DomainExpiring";
        yield* Domains.notify(domain, message, expiresOn, days);
      }),
    ),
});

/** Renewals that were paid for and did not happen. */
const missedRenewals = part("renew", {
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const domains = yield* read.query.domains.findMany({
      where: {
        status: { in: [...LiveDomainStatus.literals, "expired"] },
        RAW: ({ expiresOn, nextDue }) => sql`${expiresOn} < ${nextDue}`,
      },
    });
    return Array.filter(domains, Domains.awaitsRenewal);
  }),
  about: ({ id }) => ({ domainId: id }),
  act: ({ id }) => registrar(id, "renew"),
});

/** What registrars said of domains, summed up for the staff once a day. */
const domainFindings = attempt("findings", null, operation(Findings.sumUp)).pipe(Effect.withSpan("Daily.findings"));

const hostedLooks = attempt(
  "look",
  null,
  operation(
    Effect.flatMap(Office, ({ settings, today }) =>
      settings.lookAtHostedDomains ? Hosted.orderLooks(today) : Effect.void,
    ),
  ),
).pipe(Effect.withSpan("Daily.look"));

/** Customers for whom nothing runs and nothing is open, and who have not been here for a while. */
const resting = part("rest", {
  find: onlyIf(
    ({ settings }) => settings.restAfter,
    (after, { now }) =>
      Database.use(({ read }) =>
        read.query.customers.findMany({
          columns: { id: true },
          where: {
            status: "active",
            staysActive: false,
            createdAt: { lt: DateTime.subtractDuration(now, Duration.days(after)) },
            OR: [
              { lastLoginAt: { isNull: true } },
              { lastLoginAt: { lt: DateTime.subtractDuration(now, Duration.days(after)) } },
            ],
            ...Erasure.atRest,
          },
        }),
      ),
  ),
  about: ({ id }) => ({ customerId: id }),
  act: ({ id }) => withAccount(id)(Accounts.mark("inactive")),
});

/** Numbers that were confirmed long ago, or that nobody could say anything about yet. */
const taxIds = attempt(
  "tax_ids",
  null,
  Effect.gen(function* () {
    const asked = yield* Effect.filter(yield* Modules.authorityNames, Modules.isAsked);
    yield* Effect.forEach(asked, (authority) => operation(askAuthorityAll(authority)), { discard: true });
  }),
).pipe(Effect.withSpan("Daily.tax_ids"));

/** Servers with running services, whose panels are asked what each of them uses today, unless servers are left alone. */
const usage = attempt(
  "usage",
  null,
  Effect.gen(function* () {
    const { services } = tables;
    const { servers, today } = yield* inquiry(
      Effect.gen(function* () {
        const { read } = yield* Database;
        const { settings, today: day } = yield* Office;
        const running = read
          .selectDistinct({ id: services.serverId })
          .from(services)
          .where(and(eq(services.status, "active"), isNotNull(services.serverId)));
        return { servers: settings.watchServers ? yield* running : [], today: day };
      }),
    );
    yield* Effect.forEach(
      Array.flatMap(servers, ({ id }) => (id === null ? [] : [id])),
      (id) => operation(askUsage(id, today)),
      { discard: true },
    );
  }),
).pipe(Effect.withSpan("Daily.usage"));

const followUps = part("follow_up", {
  find: FollowUps.due,
  about: ({ customerId }) => ({ customerId }),
  act: FollowUps.send,
});

/** Affiliates learn once a month what the last one brought, if it brought anything. */
const affiliateMonths = part("affiliate_month", {
  find: Affiliates.untold,
  about: ({ customerId }) => ({ customerId }),
  act: ({ customerId, id }) => withAccount(customerId)(Affiliates.tellMonth(id)),
});

/** Accounts in which nobody has paid anything for as long as the operator keeps them. */
const erasures = part("erase", {
  find: Erasure.forgettable(),
  about: ({ id }) => ({ customerId: id }),
  act: ({ id }) => withAccount(id)(Erasure.forgetAccount()),
  made: Array.map(({ id }) => ({ customerId: id })),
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

/** Deletes what has no use any more. Only what somebody could miss is counted, under the day. */
const leftovers = Effect.gen(function* () {
  const writer = yield* Writer;
  const { now, settings, today } = yield* Office;
  const { activities, attachments, emailLogs, ticketReplies, tickets } = tables;
  const { accessTokens, authorizationCodes, blocks, changes, dailyDays, failures, hookDeliveries } = tables;
  const {
    domainFindings: findings,
    incomingMails,
    keptCalls,
    leases,
    mistakes,
    moduleLogs,
    premiumNames,
    sessions,
    tokens,
    tries,
  } = tables;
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
  yield* writer.delete(blocks).where(lt(blocks.until, now));
  yield* writer.delete(sessions).where(lt(sessions.expiresAt, now));
  yield* writer.delete(authorizationCodes).where(lt(authorizationCodes.expiresAt, now));
  yield* writer.delete(accessTokens).where(lt(accessTokens.expiresAt, now));
  yield* writer.delete(leases).where(lt(leases.until, sql`now()`));
  yield* writer.delete(tries).where(lt(tries.backAt, sql`now()`));
  yield* writer.delete(mistakes).where(lt(mistakes.createdAt, old));
  yield* writer.delete(keptCalls).where(lt(keptCalls.begunAt, sql`now() - interval '1 day'`));
  yield* writer.delete(premiumNames).where(lt(premiumNames.foundAt, Premiums.outdated(now)));
  yield* Users.removeIdle;
  yield* writer.delete(findings).where(and(findings.isTaken, lt(findings.foundAt, old)));
  const gone = yield* Effect.all([
    deleted(moduleLogs, lt(moduleLogs.createdAt, old)),
    deleted(hookDeliveries, lt(hookDeliveries.createdAt, old)),
    deleted(failures, lt(failures.createdAt, old)),
    // What waits in a ticket stays until someone has decided about it.
    deleted(
      incomingMails,
      sql`${lt(incomingMails.createdAt, ago(settings.keepIncomingMails))} and ${ne(incomingMails.outcome, "held")}`,
    ),
    deleted(dailyDays, lt(dailyDays.day, CalendarDate.addDays(today, -settings.keepModuleLogs))),
    ifOld(settings.deleteActivitiesAfter, activities, (than) => lt(activities.createdAt, than)),
    ifOld(settings.deleteMailsAfter, emailLogs, (than) => lt(emailLogs.createdAt, than)),
    // Files that nothing names any more are removed from their store afterwards.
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
  yield* writer
    .update(dailyDays)
    .set({ deleted: sql`${dailyDays.deleted} + ${Number.sumAll(gone)}` })
    .where(eq(dailyDays.day, yield* Day));
}).pipe(operation, (effect) => attempt("delete", null, effect), Effect.withSpan("Daily.delete"));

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
      exchangeRates,
      premiumPrices,
      renewals,
      // What is not waited for any more is reminded of on the same day.
      missingPayments,
      charges,
      endingMethods,
      endedMethods,
      reminders,
      lateFees,
      unpaidInvoices,
      cancellations,
      endings,
      suspensions,
      terminations,
      unpaidOrders,
      expiries,
      extraEnds,
      expiryNotices,
      missedRenewals,
      domainFindings,
      hostedLooks,
      resting,
      taxIds,
      usage,
      followUps,
      affiliateMonths,
      erasures,
      leftovers,
      attempt("delete", null, Stores.sweep),
      attempt("move", null, Stores.resume),
      attempt("backup", null, Backups.order),
    ]),
    Day,
    day,
  );
  const total = Number.sumAll(failures);
  yield* operation(end(day, total));
  return total;
}).pipe(Effect.withSpan("Daily.run"));
