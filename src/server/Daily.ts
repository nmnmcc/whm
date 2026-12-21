/**
 * The daily work: what is due is billed, charged, reminded of, suspended and
 * ended.
 *
 * The state of the records and not the calendar decides what is done. So the
 * work may run twice a day or not at all for a week; it then does what is
 * left. Its parts do not depend on each other, and a customer whose records
 * cause trouble does not stop the others.
 */
import { and, eq, exists, lt, lte, ne, or, sql } from "drizzle-orm";
import { Array, Cause, DateTime, Duration, Effect, Number, Order, pipe, Predicate, Result, String } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { Recurring } from "#domain/Cycle";
import type { CustomerId } from "#domain/Ids";
import { AuthorityName } from "#domain/Modules";
import type { Month } from "#domain/Payments";
import type { Settings } from "#domain/Settings";
import {
  BilledServiceStatus,
  LiveDomainStatus,
  LiveServiceStatus,
  OpenServiceStatus,
  RunningServiceStatus,
} from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import * as Backups from "./Backups.ts";
import * as Billables from "./Billables.ts";
import * as Currencies from "./Currencies.ts";
import { Database, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as DomainExtras from "./DomainExtras.ts";
import * as Domains from "./Domains.ts";
import * as Findings from "./Findings.ts";
import * as Holds from "./Holds.ts";
import * as Hosted from "./Hosted.ts";
import * as Invoices from "./Invoices.ts";
import { askAuthorityAll, askTaxRates, askUsage, charge, mailCustomer, provision, registrar } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Modules from "./Modules.ts";
import { audit, inquiry, Office, operation, withAccount } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import * as Premiums from "./Premiums.ts";
import * as Renewals from "./Renewals.ts";
import * as Stores from "./stores/Stores.ts";
import * as TaxRules from "./TaxRules.ts";
import * as Users from "./Users.ts";
import * as Withdrawals from "./Withdrawals.ts";

/** How often something went wrong. */
type Failures = number;

const reported = <A, E, R>(effect: Effect.Effect<A, E, R>, part: string): Effect.Effect<Failures, never, R> =>
  effect.pipe(
    Effect.as(0),
    Effect.catchCause((cause) =>
      Cause.hasInterruptsOnly(cause)
        ? Effect.interrupt
        : Effect.as(Effect.logError(`The daily work failed: ${part}`, cause), 1),
    ),
  );

/** Finds what a part of the work is about, and does it for each on its own. */
const part = <A, E1, R1, B, E2, R2>(
  name: string,
  find: Effect.Effect<ReadonlyArray<A>, E1, R1>,
  act: (item: A) => Effect.Effect<B, E2, R2>,
) =>
  inquiry(find).pipe(
    Effect.flatMap((items) => Effect.forEach(items, (item) => reported(act(item), name))),
    Effect.map(Number.sumAll),
    Effect.catchCause((cause) => reported(Effect.failCause(cause), name)),
    Effect.withSpan(`Daily.${name}`),
  );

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

const onAccount = <A, E, R>(customerId: CustomerId, effect: Effect.Effect<A, E, R>) =>
  operation(withAccount(customerId)(effect));

/**
 * What is renewed today has the rates of today. If nobody can tell them, the
 * rest does not wait for that: a job goes on asking.
 */
const taxRates = reported(
  Effect.catchTag(TaxRules.follow, "ModuleError", () => operation(askTaxRates)),
  "tax rates",
);

/** What is renewed today in another currency costs what the rates of today make of it. */
const exchangeRates = reported(Currencies.takeDaily, "exchange rates");

const renewals = part(
  "renewals",
  Effect.gen(function* () {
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
  ({ id }) => onAccount(id, Renewals.invoice),
);

/** What premium names cost follows the margin and the rates of the day, before anything is billed for them. */
const premiumPrices = part(
  "premium prices",
  Database.use(({ read }) =>
    read.query.domains.findMany({
      columns: { id: true, customerId: true, premium: true },
      where: { premium: { isNotNull: true }, status: { in: [...LiveDomainStatus.literals] } },
    }),
  ),
  ({ customerId, ...domain }) => onAccount(customerId, Premiums.reprice(domain)),
);

/** How many of the days on which something is done about an invoice have come. Each is counted from when it is due. */
const daysReached = (
  dueOn: CalendarDate.CalendarDate,
  day: CalendarDate.CalendarDate,
  offsets: ReadonlyArray<number>,
): number => Array.countBy(offsets, (offset) => CalendarDate.addDays(dueOn, offset) <= day);

/** Invoices about which something is done when they are not paid in time. */
const pursued = { status: "unpaid", hold: { isNull: true } } as const;

/** Payments that were waited for long enough. */
const missingPayments = part(
  "missing payments",
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    const waiting = yield* read.query.invoices.findMany({
      columns: { id: true, customerId: true, hold: true },
      where: { status: "unpaid", hold: { isNotNull: true } },
    });
    return Array.filter(waiting, ({ hold }) => hold?._tag === "Payment" && hold.until < today);
  }),
  ({ customerId, id }) => onAccount(customerId, Holds.lapse(id)),
);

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
const charges = part(
  "charges",
  Effect.gen(function* () {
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
  ({ canKeep, chargesTried, customerId, gateway, id, reached }) =>
    onAccount(
      customerId,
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
);

/** The month of a day, as a payment method names its last one. */
const monthOf = (day: CalendarDate.CalendarDate): Month => String.slice(0, 7)(day);

/** Tells the customers whose card ends this month, from the day that the operator chose. */
const endingMethods = part(
  "ending payment methods",
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const day = settings.endingNoticeDay;
    if (day === null || CalendarDate.dayOfMonth(today) < day) return [];
    return yield* read.query.payMethods.findMany({
      columns: { id: true, customerId: true },
      where: { expires: monthOf(today), endingTold: false },
    });
  }),
  ({ customerId, id }) =>
    onAccount(
      customerId,
      Effect.gen(function* () {
        const writer = yield* Writer;
        yield* writer.update(tables.payMethods).set({ endingTold: true }).where(eq(tables.payMethods.id, id));
        yield* mailCustomer(customerId, { _tag: "PayMethodEnding", payMethodId: id });
      }),
    ),
);

/** Forgets the cards whose last month has passed, unless the operator keeps them. */
const endedMethods = part(
  "ended payment methods",
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    if (settings.keepExpiredMethods) return [];
    return yield* read.query.payMethods.findMany({
      columns: { id: true, customerId: true },
      where: { expires: { lt: monthOf(today) } },
    });
  }),
  ({ customerId, id }) => Payments.forget(customerId, id),
);

const reminders = part(
  "reminders",
  Effect.gen(function* () {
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
  ({ customerId, id, isOverdue, reached }) =>
    onAccount(
      customerId,
      Effect.gen(function* () {
        const writer = yield* Writer;
        const invoice = yield* Ledger.invoiceOf(id);
        if (invoice.status !== "unpaid" || Predicate.isNotNull(invoice.hold)) return;
        yield* writer.update(tables.invoices).set({ remindersSent: reached }).where(eq(tables.invoices.id, id));
        yield* mailCustomer(customerId, { _tag: isOverdue ? "InvoiceOverdue" : "InvoiceReminder", invoiceId: id });
      }),
    ),
);

const lateFees = part(
  "late fees",
  onlyIf(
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
  ({ customerId, id }) => onAccount(customerId, Invoices.addLateFee(id)),
);

/**
 * Invoices for which nothing was paid for long. One for something that goes
 * on is settled in another way: that is paid for, or it ends, and the invoice
 * with it.
 */
const unpaidInvoices = part(
  "unpaid invoices",
  onlyIf(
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
  ({ customerId, id }) => onAccount(customerId, Invoices.giveUp(id)),
);

const cancellations = part(
  "cancellations",
  Effect.gen(function* () {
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
  ({ serviceId }) => operation(provision(serviceId, "terminateRequested")),
);

const endings = part(
  "services that end",
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    return yield* read.query.services.findMany({
      columns: { id: true },
      where: { status: { in: [...LiveServiceStatus.literals] }, endsOn: { lte: today } },
    });
  }),
  ({ id }) => operation(provision(id, "terminateOnDay")),
);

const suspensions = part(
  "suspensions",
  onlyIf(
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
  ({ id }) => operation(provision(id, "suspendOverdue")),
);

const terminations = part(
  "terminations",
  onlyIf(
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
  ({ id }) => operation(provision(id, "terminateOverdue")),
);

/** Orders that nobody paid for. One of which something runs already is owed for, as a renewal is. */
const unpaidOrders = part(
  "unpaid orders",
  onlyIf(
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
  ({ customerId, id }) => onAccount(customerId, Withdrawals.withdraw(id, { as: "cancelled", endsRunning: false })),
);

/** Domains whose time is over: some can still be renewed for a while. */
const expiries = part(
  "expired domains",
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    const domains = yield* read.query.domains.findMany({
      where: { status: { in: [...LiveDomainStatus.literals] }, expiresOn: { lt: today } },
    });
    return Array.filter(domains, (domain) => !Domains.awaitsRenewal(domain));
  }),
  ({ customerId, id }) => onAccount(customerId, Renewals.expire(id)),
);

const extraEnds = part(
  "extras of domains",
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    return yield* read.query.domainExtras.findMany({
      where: { status: "active", endsOn: { lte: today } },
      with: { domain: { columns: { customerId: true } } },
    });
  }),
  ({ domain, domainId, id }) => onAccount(domain.customerId, DomainExtras.over(domainId, id)),
);

/**
 * Notices before and after a domain expires, each on its day. If the work was
 * not done for some days, only the latest notice that is due then is sent.
 */
const expiryNotices = part(
  "expiry notices",
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const offsets = [...Array.map(settings.domainNoticesBefore, (days) => 0 - days), ...settings.domainNoticesAfter];
    const first = Array.reduce(offsets, 0, Math.min);
    const domains = yield* read.query.domains.findMany({
      columns: { id: true, customerId: true, expiresOn: true },
      where: {
        status: { in: [...LiveDomainStatus.literals] },
        expiresOn: { lte: CalendarDate.addDays(today, -first) },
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
  ({ days, expiresOn, ...domain }) =>
    onAccount(
      domain.customerId,
      Effect.gen(function* () {
        const { today } = yield* Office;
        const message = CalendarDate.isBefore(expiresOn, today) ? "DomainExpired" : "DomainExpiring";
        yield* Domains.notify(domain, message, expiresOn, days);
      }),
    ),
);

/** Renewals that were paid for and did not happen. */
const missedRenewals = part(
  "missed renewals",
  Effect.gen(function* () {
    const { read } = yield* Database;
    const domains = yield* read.query.domains.findMany({
      where: {
        status: { in: [...LiveDomainStatus.literals, "expired"] },
        RAW: ({ expiresOn, nextDue }) => sql`${expiresOn} < ${nextDue}`,
      },
    });
    return Array.filter(domains, Domains.awaitsRenewal);
  }),
  ({ id }) => operation(registrar(id, "renew")),
);

/** Servers with running services, whose panels are asked what each of them uses today, unless servers are left alone. */
const usage = part(
  "usage",
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    if (!settings.watchServers) return [];
    const { services } = tables;
    const servers = yield* read
      .selectDistinct({ id: services.serverId })
      .from(services)
      .where(eq(services.status, "active"));
    return Array.filterMap(servers, ({ id }) => (id === null ? Result.failVoid : Result.succeed({ id, today })));
  }),
  ({ id, today }) => operation(askUsage(id, today)),
);
/** Numbers that were confirmed long ago, or that nobody could say anything about yet. */
const taxIds = part("tax numbers", Effect.filter(AuthorityName.literals, Modules.isAsked), (authority) =>
  operation(askAuthorityAll(authority)),
);

const changeAll = <R>(name: string, change: Effect.Effect<unknown, Failure, R>) =>
  reported(operation(change), name).pipe(Effect.withSpan(`Daily.${name}`));

/** Customers for whom nothing runs and nothing is open, and who have not been here for a while. */
const resting = part(
  "inactive customers",
  onlyIf(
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
            NOT: {
              OR: [
                { services: { status: { in: [...OpenServiceStatus.literals] } } },
                { domains: { status: { in: ["pending", "pending_transfer", ...LiveDomainStatus.literals] } } },
                { invoices: { status: { in: ["draft", "unpaid"] } } },
                { orders: { status: "pending" } },
              ],
            },
          },
        }),
      ),
  ),
  ({ id }) => onAccount(id, Accounts.mark("inactive")),
);

const domainFindings = changeAll("findings about domains", Findings.sumUp);

const hostedLooks = changeAll(
  "looks at hosted domains",
  Effect.flatMap(Office, ({ settings, today }) =>
    settings.lookAtHostedDomains ? Hosted.orderLooks(today) : Effect.void,
  ),
);

/** Deletes what has no use any more. */
const leftovers = changeAll(
  "leftovers",
  Effect.gen(function* () {
    const writer = yield* Writer;
    const { now, settings } = yield* Office;
    const {
      accessTokens,
      authorizationCodes,
      blocks,
      changes,
      domainFindings: findings,
      failures,
      incomingMails,
      leases,
      moduleLogs,
      premiumNames,
      sessions,
      tokens,
    } = tables;
    const old = DateTime.subtractDuration(now, Duration.days(settings.keepModuleLogs));
    const read = DateTime.subtractDuration(now, Duration.days(settings.keepIncomingMails));
    yield* writer.delete(changes).where(lt(changes.at, sql`now() - interval '1 day'`));
    yield* writer.delete(tokens).where(lt(tokens.expiresAt, now));
    yield* writer.delete(blocks).where(lt(blocks.until, now));
    yield* writer.delete(sessions).where(lt(sessions.expiresAt, now));
    yield* writer.delete(authorizationCodes).where(lt(authorizationCodes.expiresAt, now));
    yield* writer.delete(accessTokens).where(lt(accessTokens.expiresAt, now));
    yield* writer.delete(leases).where(lt(leases.until, sql`now()`));
    yield* writer.delete(premiumNames).where(lt(premiumNames.foundAt, Premiums.outdated(now)));
    yield* writer.delete(moduleLogs).where(lt(moduleLogs.createdAt, old));
    // What waits in a ticket stays until someone has decided about it.
    yield* writer
      .delete(incomingMails)
      .where(and(lt(incomingMails.createdAt, read), ne(incomingMails.outcome, "held")));
    yield* writer.delete(failures).where(lt(failures.createdAt, old));
    yield* Users.removeIdle;
    yield* writer.delete(findings).where(and(findings.isTaken, lt(findings.foundAt, old)));
  }),
);

/** Does the work of a day, and answers how often something went wrong. */
export const run = Effect.gen(function* () {
  // What is raised first can be charged on the same day.
  const failures = yield* Effect.all([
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
    leftovers,
    reported(Stores.sweep, "files"),
    reported(Stores.resume, "moves"),
    reported(Backups.order, "backups"),
  ]);
  const total = Number.sumAll(failures);
  yield* operation(audit({ _tag: "DailyWorkDone", failures: total }));
  return total;
}).pipe(Effect.withSpan("Daily.run"));
