/**
 * The daily work: what is due is billed, charged, reminded of, suspended and
 * ended.
 *
 * The state of the records and not the calendar decides what is done. So the
 * work may be done twice a day or not at all for a week; it then does what is
 * left. Any part of it can be done alone, as none depends on another, and a
 * customer whose records cause trouble does not stop the others. What was
 * done, and what could not be, is written down each time.
 */
import {
  aliasedTable,
  and,
  count,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notExists,
  notInArray,
  or,
  type SQL,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import {
  Array,
  Context,
  DateTime,
  Duration,
  Effect,
  HashMap,
  Number,
  Option,
  Order,
  Predicate,
  Record,
  Result,
  String,
  Struct,
  pipe,
} from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { Recurring } from "#domain/Cycle";
import type { ScheduledTask } from "#domain/DailySchedule";
import { type DailyOrder, type DailyTask, inOrder, isLimited } from "#domain/DailyWork";
import { waitsUntil } from "#domain/Hold";
import type { DailyRunId } from "#domain/Ids";
import { size } from "#domain/Page";
import type { Month } from "#domain/Payments";
import { chargeDays, noticeDays, reachedBy } from "#domain/Pursuit";
import { renewedAs } from "#domain/Settings";
import type { Trouble } from "#domain/Trouble";
import { LiveDomainStatus, LiveServiceStatus, RunningServiceStatus } from "#domain/Vocabulary";

import { Actor, adminId } from "./Actor.ts";
import * as Affiliates from "./Affiliates.ts";
import * as Backups from "./Backups.ts";
import * as Billables from "./Billables.ts";
import * as Closure from "./Closure.ts";
import * as Comparison from "./Comparison.ts";
import * as Connections from "./Connections.ts";
import * as Content from "./Content.ts";
import * as Costs from "./Costs.ts";
import * as Currencies from "./Currencies.ts";
import * as DailyHistory from "./DailyHistory.ts";
import type { Subject } from "./DailyHistory.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as DomainExtras from "./DomainExtras.ts";
import * as Domains from "./Domains.ts";
import * as Downloads from "./Downloads.ts";
import * as Erasure from "./Erasure.ts";
import * as ExtensionPrices from "./ExtensionPrices.ts";
import * as Failures from "./Failures.ts";
import * as Finality from "./Finality.ts";
import * as Findings from "./Findings.ts";
import * as FollowUps from "./FollowUps.ts";
import * as Holds from "./Holds.ts";
import * as Hosted from "./Hosted.ts";
import * as Invoices from "./Invoices.ts";
import {
  askAuthorityAll,
  askCosts,
  askTaxRates,
  askAccounts,
  askUsage,
  charge,
  Jobs,
  mailCustomer,
  mailStaff,
  provision,
  registrar,
} from "./Jobs.ts";
import { type Condition, quietUntil, serviceIn, suspendedAfter, unawaited, unpaidFor } from "./LateServices.ts";
import * as Lease from "./Lease.ts";
import * as Ledger from "./Ledger.ts";
import * as Metering from "./Metering.ts";
import * as Modules from "./Modules.ts";
import * as MonthlyFigures from "./MonthlyFigures.ts";
import * as Network from "./Network.ts";
import { begun } from "./Occasion.ts";
import { asked, audit, first, inquiry, known, Office, office, onItsOwn, operation, withAccount } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import { isPlanned, plannedOn } from "./PlannedChanges.ts";
import * as Postponements from "./Postponements.ts";
import * as Premiums from "./Premiums.ts";
import * as PriceChanges from "./PriceChanges.ts";
import * as Quotes from "./Quotes.ts";
import * as Renewals from "./Renewals.ts";
import * as Services from "./Services.ts";
import * as Settings from "./Settings.ts";
import * as Settlements from "./Settlements.ts";
import * as Standing from "./Standing.ts";
import * as StatementSending from "./StatementSending.ts";
import * as Stores from "./stores/Stores.ts";
import * as TaxIds from "./TaxIds.ts";
import * as TaxRules from "./TaxRules.ts";
import { troubleOf } from "./Trouble.ts";
import * as Upgrades from "./Upgrades.ts";
import * as Usage from "./Usage.ts";
import * as Users from "./Users.ts";
import * as WatchedNames from "./WatchedNames.ts";
import * as Withdrawals from "./Withdrawals.ts";
import * as Workbench from "./Workbench.ts";

/** The time that is being worked on, under which it is written down what is done. */
class Run extends Context.Service<
  Run,
  {
    readonly id: DailyRunId;
    /** Whether staff want just these tasks. They are done for however many it is. */
    readonly isWanted: boolean;
    /** What was done for many at once in a try before this one, and is not done again. */
    readonly settled: ReadonlyArray<DailyTask>;
  }
>()("wsctl/server/Daily/Run") {}

/** Writes down what was done, or why it could not be done. The last try counts. */
const note = Effect.fnUntraced(function* (task: DailyTask, subject: Subject | null, trouble: Trouble | null = null) {
  const writer = yield* Writer;
  const { id: runId } = yield* Run;
  const { dailyEntries: entries } = tables;
  yield* writer
    .insert(entries)
    .values({ runId, task, ...subject, trouble })
    .onConflictDoUpdate({
      target: [
        entries.runId,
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

/** Does something for the daily work, which goes on if that fails. Answers nothing then. */
const attempt = <A, E, R>(task: DailyTask, subject: Subject | null, effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.asSome,
    Effect.catchCause((cause) =>
      Effect.logError(`The daily work failed: ${task}`, cause).pipe(
        Effect.andThen(
          onItsOwn(
            operation(note(task, subject, troubleOf(cause))),
            "A failure of the daily work was not written down",
          ),
        ),
        Effect.as(Option.none<A>()),
      ),
    ),
  );

/** What there is to do now: how much, and for which records, as far as it is about any. */
interface Due {
  readonly count: number;
  readonly subjects: ReadonlyArray<Subject>;
}

/**
 * A part of the work. To find out what there is to do and to do it are apart, and the second begins with the first. So
 * whoever only asks is told what would be done, and nothing is changed by that: what finds has no `Writer`.
 */
interface Part<E, R1, R2> {
  readonly due: (task: DailyTask) => Effect.Effect<Due, E, R1>;
  /** Does it, and answers for how many things that have no entry of their own. Nothing if that is known already. */
  readonly work: (task: DailyTask) => Effect.Effect<number | null, never, R2>;
}

/** A part that is done for each on its own, so that the trouble of one does not stop the others. What staff put off waits. */
const forEach = <A, E1, R1, E2, R2>({
  about,
  find,
  work,
}: {
  readonly find: Effect.Effect<ReadonlyArray<A>, E1, R1>;
  readonly about: (item: A) => Subject;
  readonly work: (item: A, task: DailyTask) => Effect.Effect<unknown, E2, R2>;
}) => {
  const now = Effect.fnUntraced(function* (task: DailyTask) {
    const isLeft = yield* Postponements.leftAlone(task);
    return Array.filter(yield* find, (item) => !isLeft(about(item)));
  });
  return {
    due: (task: DailyTask) => Effect.map(now(task), (items) => allOf(Array.map(items, about))),
    work: (task: DailyTask) =>
      Effect.flatMap(attempt(task, null, inquiry(now(task))), (found) =>
        Effect.forEach(
          Option.getOrElse(found, () => []),
          (item) => begun(attempt(task, about(item), work(item, task))),
          { discard: true },
        ),
      ).pipe(Effect.as(0)),
  };
};

/** A part whose work for each is one operation, which notes what it was done for. */
const part = <A, E1, R1, B, E2, R2>({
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
}) =>
  forEach({
    find,
    about,
    work: (item, task) =>
      operation(
        Effect.flatMap(act(item), (result) =>
          Effect.forEach(made === undefined ? [about(item)] : made(result), (each) => note(task, each), {
            discard: true,
          }),
        ),
      ),
  });

/** What there is to do, if all of it is about records. */
const allOf = (subjects: ReadonlyArray<Subject>): Due => ({ count: subjects.length, subjects });
/** What there is to do, if nobody looks at each of it. */
const onlyCounted = (amount: number): Due => ({ count: amount, subjects: [] });

/**
 * A part that is done for all at once, such as a question to a central bank. It is only counted for how many. If
 * another part fails and all is tried again, it is left as it is.
 */
const atOnce = <E1, R1, E2, R2>({
  act,
  due: found,
}: {
  readonly due: Effect.Effect<Due, E1, R1>;
  /** Does it, and answers for how many it was done. */
  readonly act: Effect.Effect<number, E2, R2>;
}) => ({
  due: () => found,
  work: (task: DailyTask) =>
    Effect.flatMap(Run, ({ settled }) =>
      Array.contains(settled, task)
        ? Effect.succeed(null)
        : Effect.map(
            attempt(task, null, act),
            Option.getOrElse(() => 0),
          ),
    ),
});

/** A part that the rules of the operator may switch off. */
const onlyIf = <A, E, R>(
  days: (office: Office["Service"]) => number | null,
  query: (days: number, office: Office["Service"]) => Effect.Effect<ReadonlyArray<A>, E, R>,
) =>
  Effect.gen(function* () {
    const own = yield* Office;
    const set = days(own);
    return Predicate.isNull(set) ? [] : yield* query(set, own);
  });

/**
 * What is renewed today has the rates of today. If nobody can tell them, the
 * rest does not wait for that: a job goes on asking.
 */
const taxRates = atOnce({
  due: Effect.map(TaxRules.followers, ({ length }) => onlyCounted(length)),
  act: Effect.catchTag(TaxRules.follow, "ModuleError", () => Effect.as(operation(askTaxRates), 0)),
});

/** What registrars ask today, after the rates by which it is told. A job goes on asking one that does not answer. */
const costs = atOnce({
  due: Effect.map(Costs.tellers, ({ length }) => onlyCounted(length)),
  act: Effect.flatMap(inquiry(Costs.tellers), (registrars) =>
    Effect.as(
      Effect.forEach(
        registrars,
        (name) => Effect.catchTag(ExtensionPrices.follow(name), "ModuleError", () => operation(askCosts(name))),
        { discard: true },
      ),
      registrars.length,
    ),
  ),
});

/** What the payment providers have sent to the bank. One that does not answer is asked again on the next day. */
const sentToBank = atOnce({
  due: Effect.map(Settlements.tellers, ({ length }) => onlyCounted(length)),
  act: Effect.flatMap(inquiry(Settlements.tellers), (gateways) =>
    Effect.as(
      Effect.forEach(
        gateways,
        (gateway) => Effect.catchTag(Settlements.follow(gateway), "ModuleError", () => Effect.void),
        {
          discard: true,
        },
      ),
      gateways.length,
    ),
  ),
});

/** What is renewed today in another currency costs what the rates of today make of it. */
const ratesDue = Effect.gen(function* () {
  const { settings } = yield* Office;
  return onlyCounted(settings.ratesDaily ? (yield* Currencies.others).length : 0);
});

const exchangeRates = atOnce({
  due: ratesDue,
  act: Effect.flatMap(inquiry(ratesDue), ({ count: amount }) =>
    amount === 0
      ? Effect.succeed(0)
      : Currencies.lookUp.pipe(Effect.andThen(operation(Currencies.takeRates)), Effect.as(amount)),
  ),
});

const renewals = part({
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { billables, cancelRequests, customers, domains, invoiceItems, invoices, meters, services } = tables;
    const { settings, today } = yield* Office;
    const last = yield* Renewals.horizon;
    const begins = ({ cycle, nextInvoice }: typeof services) =>
      or(...Array.map(Recurring.literals, (each) => and(eq(cycle, each), lte(nextInvoice, last(renewedAs(each))))));
    // Nothing is billed from the last day on: the agreed one or the one asked for, also of what an add-on is for.
    const parents = aliasedTable(services, "parents");
    const goesOn = and(
      // What gets another plan or term is billed by the rules of that.
      notExists(
        read
          .select({ one: sql`1` })
          .from(tables.upgrades)
          .where(plannedOn(services.id)),
      ),
      or(isNull(services.completesOn), lt(services.nextInvoice, services.completesOn)),
      or(isNull(services.endsOn), lt(services.nextInvoice, services.endsOn)),
      notExists(
        read
          .select({ one: sql`1` })
          .from(parents)
          .where(and(eq(parents.id, services.parentId), lte(parents.endsOn, services.nextInvoice))),
      ),
      notExists(
        read
          .select({ one: sql`1` })
          .from(cancelRequests)
          .where(
            and(
              eq(cancelRequests.done, false),
              or(eq(cancelRequests.serviceId, services.id), eq(cancelRequests.serviceId, services.parentId)),
              lte(cancelRequests.endsOn, services.nextInvoice),
            ),
          ),
      ),
    );
    const isFree = (what: typeof invoiceItems.serviceId | typeof invoiceItems.domainId, id: SQLWrapper) =>
      settings.onlyOneUnpaid
        ? notExists(
            read
              .select({ one: sql`1` })
              .from(invoiceItems)
              .innerJoin(invoices, eq(invoices.id, invoiceItems.invoiceId))
              .where(and(eq(what, id), eq(invoiceItems.standing, "billed"), eq(invoices.status, "unpaid"))),
          )
        : undefined;
    const having = (query: Parameters<typeof exists>[0]) =>
      read.select({ id: customers.id }).from(customers).where(exists(query));
    const isRunning = sql`${services.status} in ('active', 'suspended')`;
    const found = yield* having(
      read
        .select({ one: sql`1` })
        .from(services)
        .where(
          and(
            eq(services.customerId, customers.id),
            isRunning,
            begins(services),
            goesOn,
            isFree(invoiceItems.serviceId, services.id),
          ),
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
                lte(domains.nextInvoice, last("domains")),
                isFree(invoiceItems.domainId, domains.id),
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
      )
      .union(
        having(
          read
            .select({ one: sql`1` })
            .from(services)
            .innerJoin(meters, eq(meters.serviceId, services.id))
            .where(and(eq(services.customerId, customers.id), Metering.isUnbilled(meters, read))),
        ),
      );
    const changing = Array.map(yield* Renewals.billedAnew, (id) => ({ id }));
    return Array.dedupeWith([...found, ...changing], (one, other) => one.id === other.id);
  }),
  about: ({ id }) => ({ customerId: id }),
  act: ({ id }) => withAccount(id)(Renewals.invoice),
  made: Array.map(({ id }) => ({ invoiceId: id })),
});

/** What services use costs something by the month, so each month that is over is closed before anything is billed. */
const meterTurns = part({
  find: Metering.turning,
  about: ({ id }) => ({ serviceId: id }),
  act: ({ customerId, id }) => withAccount(customerId)(Metering.beginMonth(id)),
});

/** Customers are told of new prices, and the store gets them, on the days that were planned, before anything is billed. */
const priceChanges = atOnce({
  due: Effect.map(PriceChanges.due, ({ length }) => onlyCounted(length)),
  act: Effect.flatMap(inquiry(PriceChanges.due), (found) =>
    Effect.as(
      Effect.forEach(found, ({ id }) => operation(PriceChanges.advance(id)), { discard: true }),
      found.length,
    ),
  ),
});

/** What premium names cost follows the margin and the rates of the day, before anything is billed for them. */
const premiumPrices = part({
  find: Database.use(({ read }) =>
    read.query.domains.findMany({
      columns: { id: true, customerId: true, premium: true },
      where: { premium: { isNotNull: true }, status: { in: [...LiveDomainStatus.literals] } },
    }),
  ),
  about: ({ id }) => ({ domainId: id }),
  act: ({ customerId, ...domain }) => withAccount(customerId)(Premiums.reprice(domain)),
});

/** Invoices about which something is done when they are not paid in time. */
const pursued = Effect.map(Holds.Released, (released): Condition => ({
  status: "unpaid",
  AND: [{ OR: [{ hold: { isNull: true } }, { id: { in: [...released] } }] }],
}));

/** Invoices whose payment was waited for long enough. */
const unanswered = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const waiting = yield* read.query.invoices.findMany({
    columns: { id: true, customerId: true, hold: true },
    where: { status: "unpaid", hold: { isNotNull: true } },
  });
  const late = Array.filter(waiting, ({ hold }) => {
    const until = waitsUntil(hold);
    return until !== null && until < today;
  });
  // One that has arrived and is not booked waits until staff have decided.
  return yield* Effect.filter(late, ({ hold }) =>
    hold?._tag === "Payment" && hold.gateway !== null && hold.reference !== null
      ? Effect.map(Failures.isUnbooked(hold.gateway, hold.reference), (isThere) => !isThere)
      : Effect.succeed(true),
  );
});

const missingPayments = part({
  find: unanswered,
  about: ({ id }) => ({ invoiceId: id }),
  act: ({ customerId, id }) => withAccount(customerId)(Holds.lapse(id)),
});

/** The first charges of those customers who want to be told of them before, so many days ahead as they chose. */
const announcedCharges = part({
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const invoices = yield* read.query.invoices.findMany({
      where: {
        ...(yield* pursued),
        owed: true,
        chargesTried: 0,
        chargeTold: false,
        customer: { payMethods: true, chargeExempt: false, chargeNoticeDays: { isNotNull: true } },
      },
      with: { customer: { columns: { chargeExempt: true, chargeLimit: true, chargeNoticeDays: true } } },
    });
    return Array.filter(invoices, (invoice) => {
      const { chargeNoticeDays } = invoice.customer;
      const [day] = chargeDays(invoice.dueOn, settings);
      return (
        day !== undefined &&
        chargeNoticeDays !== null &&
        Payments.isCharged(invoice.customer, Ledger.balanceOf(invoice)) &&
        day > today &&
        CalendarDate.addDays(day, -chargeNoticeDays) <= today
      );
    });
  }),
  about: ({ id }) => ({ invoiceId: id }),
  act: ({ customerId, id }) =>
    withAccount(customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        yield* writer.update(tables.invoices).set({ chargeTold: true }).where(eq(tables.invoices.id, id));
        yield* mailCustomer(customerId, { _tag: "ChargeAhead", invoiceId: id });
      }),
    ),
});

/**
 * Charges an invoice on its days with what is kept for its way to pay. If
 * nothing is kept for a way in which something could be, the customer learns
 * it at the first try. The notices about the invoice follow anyway.
 */
const charges = part({
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const keepers = yield* Payments.renewers;
    const kept = { customer: { payMethods: true, chargeExempt: false } };
    const invoices = yield* read.query.invoices.findMany({
      columns: {
        id: true,
        customerId: true,
        dueOn: true,
        chargesTried: true,
        gateway: true,
        payable: true,
        paid: true,
        credit: true,
      },
      with: { customer: { columns: { chargeExempt: true, chargeLimit: true } } },
      where: {
        ...(yield* pursued),
        owed: true,
        dueOn: { lte: CalendarDate.addDays(today, settings.chargeDaysBefore) },
        customer: { chargeExempt: false },
        ...(Array.isReadonlyArrayNonEmpty(keepers) ? { OR: [kept, { gateway: { in: [...keepers] } }] } : kept),
      },
    });
    return pipe(
      Array.filter(invoices, (invoice) => Payments.isCharged(invoice.customer, Ledger.balanceOf(invoice))),
      Array.map((invoice) => ({
        ...invoice,
        reached: reachedBy(chargeDays(invoice.dueOn, settings), today),
        canKeep: invoice.gateway !== null && Array.contains(keepers, invoice.gateway),
      })),
      Array.filter(({ chargesTried, reached }) => reached > chargesTried),
    );
  }),
  about: ({ id }) => ({ invoiceId: id }),
  act: ({ canKeep, reached, ...invoice }) =>
    withAccount(invoice.customerId)(
      Effect.gen(function* () {
        const writer = yield* Writer;
        yield* writer.update(tables.invoices).set({ chargesTried: reached }).where(eq(tables.invoices.id, invoice.id));
        const methods = yield* Payments.methodsFor(invoice);
        if (Array.isReadonlyArrayNonEmpty(methods)) yield* charge(invoice.id);
        else if (canKeep && invoice.chargesTried === 0) {
          yield* mailCustomer(invoice.customerId, { _tag: "ChargeImpossible", payableId: invoice.id });
        }
      }),
    ),
});

/** The month of a day, as a payment method names its last one. */
const monthOf = (day: CalendarDate.CalendarDate): Month => String.slice(0, 7)(day);

/** Tells the customers whose card ends this month, from the day that the operator chose. */
const endingMethods = part({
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
const endedMethods = forEach({
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    if (settings.keepExpiredMethods) return [];
    return yield* read.query.payMethods.findMany({
      columns: { id: true, customerId: true },
      where: { expires: { lt: monthOf(today) } },
    });
  }),
  about: ({ customerId }) => ({ customerId }),
  work: ({ customerId, id }, task) =>
    Effect.andThen(Payments.forget(customerId, id), operation(note(task, { customerId }))),
});

/** Whether the lines of an invoice are for services that staff spare without a word. */
const spared = { service: { columns: { remindsWhileSpared: true, spareUntil: true } } } as const;
const ofSpared = {
  where: { standing: "billed" },
  columns: { id: true },
  with: { ...spared, upgrade: { columns: { id: true }, with: spared }, meter: { columns: { id: true }, with: spared } },
} as const;

const reminders = part({
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { settings, today } = yield* Office;
    const invoices = yield* read.query.invoices.findMany({
      columns: { id: true, customerId: true, issuedOn: true, dueOn: true, remindersSent: true },
      with: { items: ofSpared },
      where: {
        ...(yield* pursued),
        dueOn: { lte: CalendarDate.addDays(today, settings.remindDaysBefore ?? 0) },
        OR: [{ dueOn: { gte: today } }, { customer: { noticeExempt: false } }],
      },
    });
    return pipe(
      invoices,
      Array.filter(({ items }) => {
        const until = quietUntil(Array.map(items, serviceIn));
        return until === null || until < today;
      }),
      Array.map(({ customerId, dueOn, id, issuedOn, remindersSent }) => {
        const days = noticeDays(dueOn, settings);
        return {
          id,
          customerId,
          reached: reachedBy(days, today),
          // The mail with the invoice stands for the notices of the days before.
          sent: Math.max(remindersSent, reachedBy(days, issuedOn)),
          isOverdue: CalendarDate.isBefore(dueOn, today),
        };
      }),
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

const lateFees = part({
  find: onlyIf(
    ({ settings }) => settings.lateFee?.after ?? null,
    (after, { today }) =>
      Effect.gen(function* () {
        const { read } = yield* Database;
        return yield* read.query.invoices.findMany({
          columns: { id: true, customerId: true },
          where: {
            ...(yield* pursued),
            owed: true,
            lateFeeAdded: false,
            dueOn: { lt: today, lte: CalendarDate.addDays(today, -after) },
          },
        });
      }),
  ),
  about: ({ id }) => ({ invoiceId: id }),
  act: ({ customerId, id }) => withAccount(customerId)(Invoices.addLateFee(id)),
});

/**
 * Invoices for which nothing was paid for long. One for something that goes
 * on is settled in another way: that is paid for, or it ends, and the invoice
 * with it.
 */
const unpaidInvoices = part({
  find: onlyIf(
    ({ settings }) => settings.cancelInvoicesAfter,
    (after, { today }) =>
      Effect.gen(function* () {
        const { read } = yield* Database;
        return yield* read.query.invoices.findMany({
          columns: { id: true, customerId: true },
          where: {
            ...(yield* pursued),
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
        });
      }),
  ),
  about: ({ id }) => ({ invoiceId: id }),
  act: ({ customerId, id }) => withAccount(customerId)(Invoices.giveUp(id)),
});

const cancellations = part({
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    return yield* read.query.cancelRequests.findMany({
      columns: { serviceId: true },
      where: {
        done: false,
        endsOn: { lte: today },
        service: { status: { in: [...LiveServiceStatus.literals] } },
      },
    });
  }),
  about: ({ serviceId }) => ({ serviceId }),
  act: ({ serviceId }) => provision(serviceId, "terminateRequested"),
});

/** Ends the services whose last day has come. */
const endings = part({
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

/** Services that end by themselves soon. Whoever has cancelled one knows its last day. */
const lastDays = part({
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    const until = yield* Services.reminding;
    if (until === null) return [];
    return yield* read.query.services.findMany({
      columns: { id: true, customerId: true, endsOn: true },
      where: {
        status: { in: [...LiveServiceStatus.literals] },
        endsOn: { gt: today, lte: until },
        NOT: { cancelRequests: { done: false } },
        RAW: ({ endsOn, remindedOf }) => sql`${remindedOf} is distinct from ${endsOn}`,
      },
    });
  }),
  about: ({ id }) => ({ serviceId: id }),
  act: ({ customerId, endsOn, id }) =>
    withAccount(customerId)(
      Effect.andThen(
        Services.update(id, { remindedOf: endsOn }),
        mailCustomer(customerId, { _tag: "LastDayAhead", serviceId: id }),
      ),
    ),
});

const resumptions = part({
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    return yield* read.query.services.findMany({ columns: { id: true }, where: { resumesOn: { lte: today } } });
  }),
  about: ({ id }) => ({ serviceId: id }),
  act: ({ id }) => provision(id, "unsuspendOnDay"),
});

/** Plans and terms that services get with the renewal that begins today. Where the time stands still they come later. */
const plannedChanges = part({
  find: Effect.gen(function* () {
    const { read } = yield* Database;
    const { today } = yield* Office;
    const isOver = { cancelRequests: { done: false, endsOn: { lte: today } } } as const;
    const isPaused = { billingPausedOn: { isNotNull: true } } as const;
    return yield* read.query.upgrades.findMany({
      columns: { id: true, serviceId: true },
      where: {
        ...isPlanned,
        startsOn: { lte: today },
        service: {
          status: { in: [...LiveServiceStatus.literals] },
          NOT: { OR: [isOver, isPaused, { parent: { OR: [isOver, isPaused] } }] },
        },
      },
      with: { service: { columns: { customerId: true } } },
    });
  }),
  about: ({ serviceId }) => ({ serviceId }),
  act: ({ id, service }) => withAccount(service.customerId)(Upgrades.begin(id)),
});

const suspensions = part({
  find: onlyIf(
    ({ settings }) => settings.suspendAfter,
    (after, { today }) =>
      Effect.gen(function* () {
        const { read } = yield* Database;
        return yield* read.query.services.findMany({
          columns: { id: true },
          where: suspendedAfter(after, today, yield* Holds.Released),
        });
      }),
  ),
  about: ({ id }) => ({ serviceId: id }),
  act: ({ id }) => provision(id, "suspendOverdue"),
});

const terminations = part({
  find: onlyIf(
    ({ settings }) => settings.terminateAfter,
    (after, { today }) =>
      Effect.gen(function* () {
        const { read } = yield* Database;
        const services = yield* read.query.services.findMany({
          columns: { id: true, suspension: true },
          where: { status: "suspended", ...unpaidFor(after, today, unawaited(yield* Holds.Released)) },
        });
        // Staff decide about what staff have suspended.
        return Array.filter(services, ({ suspension }) => suspension?._tag === "Overdue");
      }),
  ),
  about: ({ id }) => ({ serviceId: id }),
  act: ({ id }) => provision(id, "terminateOverdue"),
});

/** Orders that nobody paid for. One of which something runs already is owed for, as a renewal is. */
const unpaidOrders = part({
  find: onlyIf(
    ({ settings }) => settings.cancelOrdersAfter,
    (after, { today }) =>
      Effect.gen(function* () {
        const { read } = yield* Database;
        return yield* read.query.orders.findMany({
          columns: { id: true, customerId: true },
          where: {
            status: "pending",
            invoice: { ...(yield* pursued), dueOn: { lte: CalendarDate.addDays(today, -after) } },
            NOT: { services: { status: { in: [...LiveServiceStatus.literals] } } },
          },
        });
      }),
  ),
  about: ({ id }) => ({ orderId: id }),
  act: ({ customerId, id }) => withAccount(customerId)(Withdrawals.withdraw(id, { endsRunning: false })),
});

/** Domains whose time is over: some can still be renewed for a while. */
const expiries = part({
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

const extraEnds = part({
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
const expiryNotices = part({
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
const missedRenewals = part({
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
const domainFindings = atOnce({
  due: Effect.map(Findings.untold, (found) => allOf(Array.map(found, ({ domainId }) => ({ domainId })))),
  act: operation(Findings.sumUp),
});

const looks = atOnce({
  due: Effect.gen(function* () {
    const { settings } = yield* Office;
    if (!settings.lookAtDomains) return allOf([]);
    const { hosted, registered } = yield* Hosted.watched;
    return allOf([
      ...Array.map(hosted, ({ id }) => ({ serviceId: id })),
      ...Array.map(registered, ({ id }) => ({ domainId: id })),
    ]);
  }),
  act: operation(Effect.flatMap(Office, ({ settings }) => (settings.lookAtDomains ? Hosted.daily : Effect.succeed(0)))),
});

/** Names that customers want once they are free. */
const watchedNames = atOnce({
  due: Effect.map(WatchedNames.due, (due) => allOf(Array.map(due, ({ customerId }) => ({ customerId })))),
  act: operation(WatchedNames.daily),
});

/** Customers for whom nothing runs and nothing is open, and who have not been here for a while. */
const resting = part({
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
  act: ({ id }) => withAccount(id)(Standing.mark("inactive")),
});

/** Numbers that were confirmed long ago, or that nobody could say anything about yet, by who is asked about them. */
const openTaxIds = Effect.gen(function* () {
  const all = yield* Effect.forEach(yield* Effect.filter(yield* Modules.authorityNames, Modules.isAsked), (authority) =>
    Effect.map(TaxIds.waiting(authority), (owners) => ({ authority, owners })),
  );
  return Array.filter(all, ({ owners }) => Array.isReadonlyArrayNonEmpty(owners));
});

const taxIds = atOnce({
  due: Effect.map(openTaxIds, (open) =>
    allOf(Array.flatMap(open, ({ owners }) => Array.map(owners, ({ id }) => ({ customerId: id })))),
  ),
  act: Effect.gen(function* () {
    const open = yield* inquiry(openTaxIds);
    yield* Effect.forEach(open, ({ authority }) => operation(askAuthorityAll(authority)), { discard: true });
    return Number.sumAll(Array.map(open, ({ owners }) => owners.length));
  }),
});

/**
 * Servers with running services, whose panels are asked what each of them uses. If servers are left alone, only those
 * are where something costs what is used of it.
 */
const busyServers = Effect.gen(function* () {
  const { read } = yield* Database;
  const { servers, services } = tables;
  const { settings } = yield* Office;
  if (!settings.watchServers) return yield* Usage.metered;
  const busy = yield* read
    .select({ id: servers.id })
    .from(servers)
    .where(
      exists(
        read
          .select({ one: sql`1` })
          .from(services)
          .where(and(inArray(services.status, RunningServiceStatus.literals), eq(services.serverId, servers.id))),
      ),
    );
  return Array.map(busy, Struct.get("id"));
});

const usage = atOnce({
  due: Effect.map(busyServers, ({ length }) => onlyCounted(length)),
  act: Effect.gen(function* () {
    const servers = yield* inquiry(busyServers);
    yield* Effect.forEach(servers, (id) => operation(askUsage(id)), { discard: true });
    return servers.length;
  }),
});

/** The accounts of each server that tells them are compared with the services here. */
const comparisons = atOnce({
  due: Effect.map(Comparison.comparable, ({ length }) => onlyCounted(length)),
  act: Effect.gen(function* () {
    const servers = yield* inquiry(Comparison.comparable);
    yield* Effect.forEach(servers, (id) => operation(askAccounts(id)), { discard: true });
    return servers.length;
  }),
});

const followUps = part({
  find: FollowUps.due,
  about: ({ customerId }) => ({ customerId }),
  act: FollowUps.send,
});

/** Quotes that end soon. They are for customers and for others, so that they are only counted. */
const quoteReminders = atOnce({
  due: Effect.map(Quotes.unreminded, ({ length }) => onlyCounted(length)),
  act: Effect.gen(function* () {
    const found = yield* inquiry(Quotes.unreminded);
    yield* Effect.forEach(found, ({ id }) => operation(Quotes.remind(id)), { discard: true });
    return found.length;
  }),
});

const workAhead = atOnce({
  due: Effect.map(Network.unannounced, ({ length }) => onlyCounted(length)),
  act: Effect.gen(function* () {
    const found = yield* inquiry(Network.unannounced);
    yield* Effect.forEach(found, ({ id }) => operation(Network.announce(id)), { discard: true });
    return found.length;
  }),
});

/** Affiliates learn once a month what the last one brought, if it brought anything. */
const affiliateMonths = part({
  find: Affiliates.untold,
  about: ({ customerId }) => ({ customerId }),
  act: ({ customerId, id }) => withAccount(customerId)(Affiliates.tellMonth(id)),
});

/** Statements of accounts whose customers want them for each month or quarter. */
const statements = part({
  find: StatementSending.waiting,
  about: ({ id }) => ({ customerId: id }),
  act: ({ id }) =>
    Effect.map(withAccount(id)(StatementSending.sendNext), (isSent) => (isSent ? [{ customerId: id }] : [])),
  made: (sent) => sent,
});

/** Those of one month, whatever they are. */
const monthlyFigures = atOnce({ due: Effect.succeed(onlyCounted(1)), act: Effect.as(MonthlyFigures.keep, 1) });

/** Accounts that have taken in another one, once the last day is over on which the two can be split. */
const mergers = part({
  find: Finality.due,
  about: ({ customerId }) => ({ customerId }),
  act: ({ customerId }) => withAccount(customerId)(Finality.finish()),
});

/** Accounts in which nobody has paid anything for as long as the operator keeps them. */
const closures = part({
  find: Closure.due(),
  about: ({ id }) => ({ customerId: id }),
  act: ({ id }) => withAccount(id)(Closure.carryOut),
  made: Array.map(({ id }) => ({ customerId: id })),
});

const erasures = part({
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

/** The rows of a table for which something is true. */
type Rows = readonly [table: PgTable, condition: SQL];

/** What has no use any more, apart from what somebody could miss. Only of that it is told how much there was. */
const outdated = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now, settings, today } = yield* Office;
  const { activities, attachments, emailLogs, ticketReplies, tickets } = tables;
  const { accessTokens, assignments, authorizationCodes, blocks, changes, dailyRuns, failures, hookDeliveries } =
    tables;
  const {
    digestEntries,
    domainFindings: findings,
    domainOffers,
    fieldValues,
    formerFiles,
    formerSettings,
    forwardConsents,
    incomingMails,
    keptCalls,
    leases,
    methodLinks,
    missedSearches,
    mistakes,
    moduleLogs,
    paymentLinks,
    postponements,
    premiumNames,
    sessions,
    sharedSecrets,
    ticketDrafts,
    ticketVisits,
    passes,
    passwordLinks,
    signIns,
    tokens,
    tries,
    wrongTries,
  } = tables;
  const ago = (days: number) => DateTime.subtractDuration(now, Duration.days(days));
  const old = ago(settings.keepModuleLogs);
  const ifOld = (days: number | null, table: PgTable, isOld: (than: DateTime.Utc) => SQL): ReadonlyArray<Rows> =>
    Predicate.isNull(days) ? [] : [[table, isOld(ago(days))]];
  const quietTickets = (than: DateTime.Utc) =>
    read
      .select({ id: tickets.id })
      .from(tickets)
      .where(and(eq(tickets.status, "closed"), lt(tickets.lastReplyAt, than)));
  const unmissed: ReadonlyArray<Rows> = [
    [changes, lt(changes.at, sql`now() - interval '1 day'`)],
    [tokens, lt(tokens.expiresAt, now)],
    // Whoever gave one sees for a while who had it, and how often they came.
    [passes, lt(passes.until, ago(30))],
    // What nobody has agreed to in time is wanted no more. Whoever has agreed is not asked again.
    [forwardConsents, sql`${forwardConsents.agreedAt} is null and ${forwardConsents.until} < now()`],
    [passwordLinks, lt(passwordLinks.expiresAt, now)],
    [blocks, lt(blocks.until, now)],
    [sessions, lt(sessions.expiresAt, now)],
    [signIns, lt(signIns.expiresAt, now)],
    [wrongTries, lt(wrongTries.until, now)],
    [authorizationCodes, lt(authorizationCodes.expiresAt, now)],
    [accessTokens, lt(accessTokens.expiresAt, now)],
    [formerSettings, lt(formerSettings.until, now)],
    [sharedSecrets, lt(sharedSecrets.endsAt, now)],
    // What nothing names any more is removed from its store afterwards.
    [formerFiles, lt(formerFiles.keptUntil, now)],
    [postponements, lte(postponements.until, today)],
    [domainOffers, lt(domainOffers.until, today)],
    [methodLinks, lt(methodLinks.until, today)],
    [leases, lt(leases.until, sql`now()`)],
    // A payment that began on the last day may take some weeks, and its receipt goes where the link says.
    [paymentLinks, lt(paymentLinks.until, CalendarDate.addDays(today, -60))],
    [tries, lt(tries.backAt, sql`now()`)],
    [mistakes, lt(mistakes.createdAt, old)],
    [keptCalls, lt(keptCalls.begunAt, sql`now() - interval '1 day'`)],
    [premiumNames, lt(premiumNames.foundAt, Premiums.outdated(now))],
    [assignments, yield* Workbench.settled],
    [ticketVisits, lt(ticketVisits.seenAt, ago(1))],
    // The mail that has them may be sent once more for some days.
    [digestEntries, lt(digestEntries.toldAt, ago(7))],
    // Whoever opens a ticket again after so long fills its passwords in anew.
    [
      fieldValues,
      sql`${isNotNull(fieldValues.secret)} and ${inArray(
        fieldValues.ticketId,
        read
          .select({ id: tickets.id })
          .from(tickets)
          .where(lt(tickets.closedAt, ago(30))),
      )}`,
    ],
    [missedSearches, lte(missedSearches.day, CalendarDate.addDays(today, -Content.missedFor))],
    // What nobody has gone on with for so long nobody will send.
    [ticketDrafts, lt(ticketDrafts.changedAt, ago(90))],
    [findings, sql`${findings.isTaken} and ${lt(findings.foundAt, old)}`],
  ];
  const missed: ReadonlyArray<Rows> = [
    [moduleLogs, lt(moduleLogs.createdAt, old)],
    [hookDeliveries, lt(hookDeliveries.createdAt, old)],
    [tables.connectionTests, lt(tables.connectionTests.createdAt, old)],
    [tables.mailAccountDays, lt(tables.mailAccountDays.day, CalendarDate.addDays(today, -settings.keepModuleLogs))],
    // Money that has moved and is not booked waits for a decision, however long that takes.
    [failures, sql`${lt(failures.createdAt, old)} and ${isNull(failures.moved)}`],
    // What waits in a ticket stays until someone has decided about it.
    [
      incomingMails,
      sql`${lt(incomingMails.createdAt, ago(settings.keepIncomingMails))} and ${ne(incomingMails.outcome, "held")}`,
    ],
    [dailyRuns, lt(dailyRuns.day, CalendarDate.addDays(today, -settings.keepModuleLogs))],
    ...ifOld(settings.deleteActivitiesAfter, activities, (than) => lt(activities.createdAt, than)),
    ...ifOld(settings.deleteMailsAfter, emailLogs, (than) => lt(emailLogs.createdAt, than)),
    // Files that nothing names any more are removed from their store afterwards.
    ...ifOld(settings.deleteAttachmentsAfter, attachments, (than) =>
      inArray(
        attachments.replyId,
        read
          .select({ id: ticketReplies.id })
          .from(ticketReplies)
          .where(inArray(ticketReplies.ticketId, quietTickets(than))),
      ),
    ),
    ...ifOld(settings.deleteTicketsAfter, tickets, (than) => inArray(tickets.id, quietTickets(than))),
  ];
  return { missed, unmissed };
});

const leftovers = atOnce({
  due: Effect.gen(function* () {
    const { read } = yield* Database;
    const { missed } = yield* outdated;
    const counts = yield* Effect.forEach(missed, ([table, condition]) => read.$count(table, condition));
    return onlyCounted(Number.sumAll(counts));
  }),
  act: operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { missed, unmissed } = yield* outdated;
      yield* Effect.forEach(unmissed, ([table, condition]) => writer.delete(table).where(condition), { discard: true });
      yield* Users.removeIdle;
      yield* Settings.forgetFiles;
      return Number.sumAll(yield* Effect.forEach(missed, ([table, condition]) => deleted(table, condition)));
    }),
  ),
});

const unusedFiles = atOnce({ due: Effect.map(Stores.unused, onlyCounted), act: Stores.sweep });

const strayFiles = atOnce({
  due: Effect.map(Stores.astrayKinds, (kinds) => onlyCounted(Number.sumAll(Array.map(kinds, Struct.get("elsewhere"))))),
  act: operation(Stores.resume),
});

const backupDue = Effect.map(Backups.view, ({ target }) => onlyCounted(target === null ? 0 : 1));

const backups = atOnce({
  due: backupDue,
  act: Effect.flatMap(inquiry(backupDue), ({ count: amount }) => Effect.as(Backups.order, amount)),
});

const connectionTests = atOnce({ due: Effect.map(Connections.testable, onlyCounted), act: Connections.testAll });

const fileChecks = atOnce({ due: Effect.map(Downloads.checkable, onlyCounted), act: Downloads.checkAll });

/** What each task does. They are done in the order of `DailyTask`. */
const parts = {
  tax_rates: taxRates,
  exchange_rates: exchangeRates,
  costs,
  settlements: sentToBank,
  reprice: premiumPrices,
  price_change: priceChanges,
  change_plan: plannedChanges,
  merge: mergers,
  meter: meterTurns,
  invoice: renewals,
  lapse: missingPayments,
  charge: charges,
  tell_charge: announcedCharges,
  warn_card: endingMethods,
  forget_card: endedMethods,
  remind: reminders,
  remind_quote: quoteReminders,
  late_fee: lateFees,
  give_up: unpaidInvoices,
  remind_last_day: lastDays,
  end: cancellations,
  last_day: endings,
  resume: resumptions,
  suspend: suspensions,
  terminate: terminations,
  withdraw: unpaidOrders,
  expire: expiries,
  extra_end: extraEnds,
  notice: expiryNotices,
  renew: missedRenewals,
  findings: domainFindings,
  look: looks,
  free_names: watchedNames,
  rest: resting,
  tax_ids: taxIds,
  usage,
  compare: comparisons,
  test: connectionTests,
  check_files: fileChecks,
  announce_work: workAhead,
  follow_up: followUps,
  affiliate_month: affiliateMonths,
  statement: statements,
  figures: monthlyFigures,
  delete: leftovers,
  close: closures,
  erase: erasures,
  sweep: unusedFiles,
  move: strayFiles,
  backup: backups,
} satisfies Record<DailyTask, Part<unknown, unknown, unknown>>;

/** What a task would be done for if it began now. */
export const due = Effect.fn("Daily.due")(function* (task: DailyTask) {
  const { count: amount, subjects } = yield* parts[task].due(task);
  const shown = Array.take(subjects, size);
  return { task, count: amount, subjects: Array.getSomes(Array.map(shown, yield* DailyHistory.named(shown))) };
});

/** Something that a task will do for a record, and when. */
export interface Foreseen {
  readonly task: ScheduledTask;
  readonly subject: Subject;
  readonly day: CalendarDate.CalendarDate;
  readonly at: DateTime.Utc;
}

/**
 * What some tasks will do each of the next times, if nothing else happens until then: for each record the first time, as
 * it is over after that. Nobody foretells what comes of something that is still to be done, such as the reminders of an
 * invoice that is not issued yet.
 */
export const ahead = Effect.fn("Daily.ahead")(function* (tasks: ReadonlyArray<ScheduledTask>, many: number) {
  const found = yield* Effect.forEach(yield* DailyHistory.times(many), (then) =>
    Effect.gen(function* () {
      const released = Array.map(yield* unanswered, Struct.get("id"));
      return yield* Effect.forEach(tasks, (task) =>
        Effect.map(parts[task].due(task), ({ subjects }) =>
          Array.map(subjects, (subject): Foreseen => ({ task, subject, day: then.today, at: then.now })),
        ),
      ).pipe(Effect.provideService(Holds.Released, released));
    }).pipe(Effect.provideService(Office, then)),
  );
  const all = Array.flatten(Array.flatten(found));
  return Array.map(
    Record.values(Array.groupBy(all, ({ subject, task }) => `${task} ${DailyHistory.idOf(subject)}`)),
    Array.headNonEmpty,
  );
});

/** Which files nothing refers to is only known to whoever looks at all of them, wherever they lie. */
type Countable = Exclude<DailyTask, "sweep">;
export const isCountable = (task: DailyTask): task is Countable => task !== "sweep";

/** For how much each of some tasks does something the next time, by what is known now. */
export const counted = Effect.fn("Daily.counted")(function* (tasks: ReadonlyArray<Countable>) {
  const [then] = yield* DailyHistory.times(1);
  const amounts = yield* Effect.forEach(
    tasks,
    Effect.fnUntraced(function* (task) {
      const { count: amount } = yield* parts[task].due(task);
      return [task, amount] as const;
    }),
  ).pipe(Effect.provideService(Office, then));
  return HashMap.fromIterable<DailyTask, number>(amounts);
});

const does = Effect.fnUntraced(function* (task: DailyTask) {
  return yield* parts[task].work(task);
});

/** For how many a task has more to do than it may do by itself, if it has. */
const tooMuch = Effect.fnUntraced(function* (task: DailyTask) {
  if (!isLimited(task)) return null;
  const { settings } = yield* Office;
  const limit = settings.taskLimits[task];
  if (limit === null) return null;
  const { count: amount } = yield* parts[task].due(task);
  return amount > limit ? amount : null;
});

/** Does a task, and writes down how it went. */
const perform = Effect.fnUntraced(function* (task: DailyTask) {
  const { id: runId, isWanted } = yield* Run;
  // If nobody can tell, the task itself says why.
  const heldBack = isWanted ? null : yield* Effect.catchCause(inquiry(tooMuch(task)), () => Effect.succeed(null));
  const [took, amount] =
    heldBack === null
      ? yield* Effect.timed(Effect.withSpan(does(task), `Daily.${task}`))
      : ([Duration.zero, 0] as const);
  if (Predicate.isNull(amount)) return;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { dailyResults: results } = tables;
      const { now } = yield* Office;
      const result = { counted: amount, heldBack, endedAt: now, took: Math.round(Duration.toMillis(took)) };
      yield* writer
        .insert(results)
        .values({ runId, task, ...result })
        .onConflictDoUpdate({ target: [results.runId, results.task], set: result });
    }),
  );
});

const isTrouble = (runId: DailyRunId) =>
  and(eq(tables.dailyEntries.runId, runId), isNotNull(tables.dailyEntries.trouble));

const begin = Effect.fnUntraced(function* (id: DailyRunId) {
  const writer = yield* Writer;
  const { dailyEntries: entries, dailyResults: results, dailyRuns: runs } = tables;
  const { now } = yield* Office;
  const run = yield* asked(first(writer.update(runs).set({ beganAt: now }).where(eq(runs.id, id)).returning()));
  const settled = yield* writer
    .select({ task: results.task })
    .from(results)
    .where(
      and(
        eq(results.runId, id),
        notInArray(results.task, writer.select({ task: entries.task }).from(entries).where(isTrouble(id))),
      ),
    );
  // What failed before is tried again now.
  yield* writer.delete(entries).where(isTrouble(id));
  return { ...run, settled: Array.map(settled, Struct.get("task")) };
});

const end = Effect.fnUntraced(function* ({
  cause,
  day,
  endedAt: before,
  id,
  tasks,
}: typeof tables.dailyRuns.$inferSelect) {
  const writer = yield* Writer;
  const { dailyEntries: entries, dailyRuns: runs } = tables;
  const { now } = yield* Office;
  const failures = yield* writer.$count(entries, isTrouble(id));
  yield* writer.update(runs).set({ endedAt: now }).where(eq(runs.id, id));
  yield* audit({ _tag: "DailyWorkDone", day, tasks, failures });
  if (cause === "hour" && Predicate.isNull(before)) yield* mailStaff({ _tag: "StaffSummary", runId: id });
  return failures;
});

/** One at a time does the work. What two of them find at once, such as a reminder that is due, would be done twice. */
const alone = Lease.throughout(DailyHistory.subject);

/** Does what was ordered, and answers how often something went wrong. */
const follow = Effect.fnUntraced(function* (id: DailyRunId) {
  const { settled, ...run } = yield* operation(begin(id));
  yield* Effect.provideService(
    Effect.forEach(inOrder(run.tasks), perform, { discard: true }),
    Run,
    Run.of({ id, settled, isWanted: run.cause === "staff" && run.tasks !== null }),
  );
  return yield* operation(end(run));
});

/** Does what was ordered before, and answers how often something went wrong. */
export const run = (id: DailyRunId) => alone(follow(id)).pipe(Effect.withSpan("Daily.run"));

/** Writes down that the work of today shall be done, all of it or some tasks. */
const enter = Effect.fnUntraced(function* (
  order: Pick<typeof tables.dailyRuns.$inferInsert, "adminId" | "cause" | "program">,
  tasks: DailyOrder["tasks"],
) {
  const writer = yield* Writer;
  const { now, today: day } = yield* Office;
  return Array.head(
    yield* writer
      .insert(tables.dailyRuns)
      .values({ ...order, day, tasks, orderedAt: now })
      .onConflictDoNothing()
      .returning({ id: tables.dailyRuns.id }),
  );
});

const ask = (runId: DailyRunId) => Jobs.use((jobs) => jobs.offer({ _tag: "Daily", runId }));

/** Orders all of the work of a day when its hour has come. However many processes do so, it is done once. */
export const orderOnTime = Effect.gen(function* () {
  const { now, settings, today } = yield* office;
  if (DateTime.getPart(DateTime.setZone(now, settings.timeZone), "hour") < settings.dailyHour) return;
  if (yield* DailyHistory.isOrdered(today)) return;
  yield* operation(
    Effect.flatMap(
      enter({ cause: "hour" }, null),
      Option.match({ onNone: () => Effect.void, onSome: ({ id }) => ask(id) }),
    ),
  );
}).pipe(Effect.withSpan("Daily.orderOnTime"));

/** The same for somebody who wants it now, whether or not it was done today. */
const demand = Effect.fnUntraced(function* (order: Parameters<typeof enter>[0], tasks: DailyOrder["tasks"]) {
  const { id } = yield* known(Effect.map(enter(order, tasks), Option.getOrUndefined));
  yield* audit({ _tag: "DailyWorkOrdered", tasks });
  return id;
});

/** Has the work done at once for the administrator who acts, all of it or some tasks. */
export const order = Effect.fn("Daily.order")(function* ({ tasks }: DailyOrder) {
  const actor = yield* Actor;
  const program = actor._tag === "Admin" ? (actor.program?.name ?? null) : null;
  const id = yield* demand({ cause: "staff", adminId: Option.getOrNull(adminId(actor)), program }, tasks);
  yield* ask(id);
  return id;
});

/** Does the work here and now for whoever runs wsctl, all of it or some tasks. */
export const work = Effect.fn("Daily.work")(function* ({ tasks }: DailyOrder) {
  return yield* alone(
    Effect.gen(function* () {
      const id = yield* operation(demand({ cause: "command" }, tasks));
      yield* follow(id);
      return id;
    }),
  );
});
