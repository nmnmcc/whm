/**
 * What services use, in money. Readings are kept by day, and a meter for each
 * thing that costs something counts them until the month is over, the plan
 * changes or the service ends. Then it is closed, and what it came to is a
 * line of the next invoice.
 *
 * Everything that is counted or closed is so on the locked account. A reading
 * is therefore either in a meter before that is closed or in the one after it,
 * and never in both or in none.
 */
import {
  and,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  min,
  ne,
  notExists,
  or,
  sql,
  sum,
} from "drizzle-orm";
import { Array, Effect, Function, Option, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Period } from "#domain/Cycle";
import type { ServiceId } from "#domain/Ids";
import {
  measures,
  nextMonth,
  partOf,
  Quantity,
  quantityOf,
  state,
  type ServiceUse,
  type Statement,
  sumOf,
  tariffFor,
  type UsageLimit,
  warningFor,
} from "#domain/Metering";
import type { Usage } from "#domain/Services";
import { isLiveService, LiveServiceStatus, type Metric } from "#domain/Vocabulary";
import { during, named } from "#localization/Counted";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import type * as Invoices from "./Invoices.ts";
import { mailCustomer, provision } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { Account, accountMoney, accountWording, asked, known, Office } from "./Operation.ts";
import { ofInvoice } from "./Reference.ts";
import * as Taxes from "./Taxes.ts";
import { termsOf } from "./Terms.ts";
import * as UsagePrices from "./UsagePrices.ts";

export type Meter = typeof tables.meters.$inferSelect;

type Metered = Pick<
  typeof tables.services.$inferSelect,
  "customerId" | "id" | "limitReachedOn" | "productId" | "quantity" | "status" | "suspension" | "usageLimit"
>;

const find = Effect.fnUntraced(function* (id: ServiceId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* read.query.services.findFirst({
    where: { id, customerId: customer.id },
    columns: {
      id: true,
      customerId: true,
      productId: true,
      quantity: true,
      status: true,
      suspension: true,
      usageLimit: true,
      limitReachedOn: true,
    },
  });
});
const serviceOf = (id: ServiceId) => asked(find(id));

const runningOf = Effect.fnUntraced(function* (serviceId: ServiceId) {
  const { read } = yield* Database;
  return yield* read.query.meters.findMany({
    where: { serviceId, endsOn: { isNull: true } },
    orderBy: { metric: "asc" },
  });
});

/** What the readings of some days come to. */
const usedIn = Effect.fnUntraced(function* ({ metric, serviceId }: Meter, { end, start }: Period) {
  const { read } = yield* Database;
  const { usageDays: days } = tables;
  const [found] = yield* read
    .select({ total: sum(days.amount).mapWith(globalThis.Number), count: sql`count(*)`.mapWith(globalThis.Number) })
    .from(days)
    .where(and(eq(days.serviceId, serviceId), eq(days.metric, metric), gte(days.day, start), lt(days.day, end)));
  return quantityOf(metric, found?.total ?? 0, found?.count ?? 0);
});

/** What the customer pays for what a meter counts, at the terms that they have now. */
const tariffOf = Effect.fnUntraced(function* ({ productId, tariff }: Meter) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const product = yield* known(read.query.products.findFirst({ where: { id: productId }, columns: { taxable: true } }));
  const { discount } = yield* termsOf(customer);
  const { relief } = yield* Taxes.ofAccount(customer);
  return tariffFor(tariff, { discount, relief }, product);
});

/** What a meter comes to if it counts until a day. */
const statementOf = Effect.fnUntraced(function* (
  meter: Meter,
  end: CalendarDate.CalendarDate,
  how: { readonly changes: boolean },
) {
  const { read } = yield* Database;
  const { meters } = tables;
  const { metric, serviceId, startsOn: start } = meter;
  const month = CalendarDate.addMonths(start, 0, 1);
  const [earliest] = yield* read
    .select({ day: min(meters.startsOn) })
    .from(meters)
    .where(and(eq(meters.serviceId, serviceId), eq(meters.metric, metric), gte(meters.startsOn, month)));
  const part = partOf(metric, { start, end }, { since: earliest?.day ?? start, ...how });
  return state(metric, yield* tariffOf(meter), yield* usedIn(meter, { start, end }), part);
});

/** Ends the counting of a meter. One that has not begun to count is gone without a trace. */
const close = Effect.fnUntraced(function* (
  meter: Meter,
  end: CalendarDate.CalendarDate,
  how: { readonly changes: boolean },
) {
  const writer = yield* Writer;
  const { meters } = tables;
  if (end <= meter.startsOn) {
    yield* writer.delete(meters).where(eq(meters.id, meter.id));
    return;
  }
  const statement = yield* statementOf(meter, end, how);
  yield* writer
    .update(meters)
    .set({ endsOn: end, statement, amount: sumOf(statement) })
    .where(eq(meters.id, meter.id));
});

const tariffsFor = Effect.fnUntraced(function* ({ productId }: Pick<Metered, "productId">) {
  const { currency } = yield* Account;
  return Predicate.isNull(productId) ? [] : yield* UsagePrices.tariffsOf(productId, currency.code);
});

/** The first day that no meter of a service has counted for good. */
const openSince = Effect.fnUntraced(function* (serviceId: ServiceId, metric: Metric, day: CalendarDate.CalendarDate) {
  const { read } = yield* Database;
  const last = yield* read.query.meters.findFirst({ where: { serviceId, metric }, orderBy: { startsOn: "desc" } });
  return CalendarDate.max(day, last?.endsOn ?? last?.startsOn ?? day);
});

/** Has a meter count from a day on, with the prices that the plan has now. */
const begin = Effect.fnUntraced(function* (
  { id: serviceId, quantity }: Metered,
  { metric, productId, tariff }: UsagePrices.Offered,
  day: CalendarDate.CalendarDate,
  warned: Meter["warned"] = null,
) {
  const writer = yield* Writer;
  yield* writer.insert(tables.meters).values({
    serviceId,
    metric,
    productId,
    quantity,
    startsOn: yield* openSince(serviceId, metric, day),
    // Whoever has several of a plan has what each of them includes.
    tariff: { ...tariff, included: Quantity.make(tariff.included * quantity) },
    warned,
  });
});

/** Closes what has counted a month that is over, and has it counted anew. Answers whether there was any. */
const turnOnce = Effect.fnUntraced(function* (service: Metered) {
  const { today } = yield* Office;
  const over = Array.filter(yield* runningOf(service.id), ({ startsOn }) => nextMonth(startsOn) <= today);
  if (Array.isReadonlyArrayEmpty(over)) return false;
  const tariffs = isLiveService(service.status) ? yield* tariffsFor(service) : [];
  yield* Effect.forEach(
    over,
    Effect.fnUntraced(function* (meter) {
      const end = nextMonth(meter.startsOn);
      yield* close(meter, end, { changes: false });
      const next = Array.findFirst(tariffs, ({ metric }) => metric === meter.metric);
      if (Option.isNone(next)) return;
      // What is there at a time stays there, so nobody is warned of it again.
      const stays = measures[meter.metric].comesTo === "average";
      yield* begin(service, next.value, end, stays ? meter.warned : null);
    }),
    { discard: true },
  );
  return true;
});

/**
 * Closes what has counted for months that are over. What goes on is counted
 * anew, with the prices of now. There are several months if the daily work has
 * not run for long.
 */
const turn = (service: Metered) => Effect.repeat(turnOnce(service), { while: Function.identity<boolean> });

/** The counters of an account that was just made stand at zero, so what they say first was used since then. */
export const fromZero = Effect.fn("Metering.fromZero")(function* (serviceId: ServiceId) {
  const writer = yield* Writer;
  const { now: readAt, today: day } = yield* Office;
  const counted = Array.filter(yield* runningOf(serviceId), ({ metric }) => measures[metric].comesTo === "sum");
  if (!Array.isReadonlyArrayNonEmpty(counted)) return;
  yield* writer
    .insert(tables.usageDays)
    .values(Array.map(counted, ({ metric }) => ({ serviceId, metric, day, amount: 0, counter: 0, readAt })))
    .onConflictDoNothing();
});

/**
 * Has the meters of a service follow what it has become: another plan, more of
 * it, or something that begins to run or has ended. Its last day counts.
 */
export const follow = Effect.fn("Metering.follow")(function* (
  id: ServiceId,
  before: Pick<Metered, "productId" | "quantity" | "status">,
) {
  const { today } = yield* Office;
  const service = yield* known(find(id));
  yield* turn(service);
  const running = yield* runningOf(id);
  if (!isLiveService(service.status)) {
    const tomorrow = CalendarDate.addDays(today, 1);
    yield* Effect.forEach(running, (meter) => close(meter, tomorrow, { changes: false }), { discard: true });
    return;
  }
  const hasRun = isLiveService(before.status);
  if (hasRun && before.productId === service.productId && before.quantity === service.quantity) return;
  yield* Effect.forEach(running, (meter) => close(meter, today, { changes: true }), { discard: true });
  const tariffs = yield* tariffsFor(service);
  yield* Effect.forEach(tariffs, (offered) => begin(service, offered, today), { discard: true });
});

/** The condition that something of a plan costs something since an earlier month, which a service does not have counted. */
const isUncounted = Effect.fnUntraced(function* (
  { id, productId }: typeof tables.services,
  month: CalendarDate.CalendarDate,
) {
  const { read } = yield* Database;
  const { meters, usageTerms: terms } = tables;
  return exists(
    read
      .select({ one: sql`1` })
      .from(terms)
      .where(
        and(
          eq(terms.productId, productId),
          lt(terms.introducedOn, month),
          notExists(
            read
              .select({ one: sql`1` })
              .from(meters)
              .where(and(eq(meters.serviceId, id), eq(meters.metric, terms.metric), isNull(meters.endsOn))),
          ),
        ),
      ),
  );
});

/** The services whose meters have counted a month that is over, or that begin to cost something with this month. */
export const turning = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { meters, services } = tables;
  const month = CalendarDate.addMonths(today, 0, 1);
  return yield* read
    .select({ id: services.id, customerId: services.customerId })
    .from(services)
    .where(
      or(
        exists(
          read
            .select({ one: sql`1` })
            .from(meters)
            .where(and(eq(meters.serviceId, services.id), isNull(meters.endsOn), lt(meters.startsOn, month))),
        ),
        and(inArray(services.status, LiveServiceStatus.literals), yield* isUncounted(services, month)),
      ),
    )
    .orderBy(services.id);
}).pipe(Effect.withSpan("Metering.turning"));

/** Has a new month begin for what a service uses, also for what costs something only since then. */
export const beginMonth = Effect.fn("Metering.beginMonth")(function* (id: ServiceId) {
  const { today } = yield* Office;
  const service = yield* serviceOf(id);
  yield* turn(service);
  if (!isLiveService(service.status)) return;
  const month = CalendarDate.addMonths(today, 0, 1);
  const counted = Array.map(yield* runningOf(id), Struct.get("metric"));
  const added = Array.filter(
    yield* tariffsFor(service),
    ({ introducedOn, metric }) => introducedOn < month && !Array.contains(counted, metric),
  );
  yield* Effect.forEach(added, (offered) => begin(service, offered, month), { discard: true });
  // Whoever has set a limit has set it for each month.
  if (service.suspension?._tag === "Limit") yield* provision(id, "unsuspendLimit");
});

interface Reading {
  readonly metric: Metric;
  readonly told: number;
  readonly quota: number | null;
}

const megabytes = (size: number): number => Math.max(0, Math.round(size));

const reading = (metric: Metric, told: number | null, quota: number | null): ReadonlyArray<Reading> =>
  Predicate.isNull(told)
    ? []
    : [{ metric, told: megabytes(told), quota: Predicate.isNull(quota) ? null : megabytes(quota) }];

const readingsIn = ({ diskLimit, diskMegabytes, trafficLimit, trafficMegabytes }: Usage): ReadonlyArray<Reading> => [
  ...reading("disk", diskMegabytes, diskLimit),
  ...reading("traffic", trafficMegabytes, trafficLimit),
];

/**
 * What went through since a counter was asked last. One that stands lower than
 * before has begun anew in the meantime. What it said the first time is from
 * a time that nobody has counted.
 */
const since = Effect.fnUntraced(function* (serviceId: ServiceId, metric: Metric, told: number) {
  const { read } = yield* Database;
  const { usageDays: days } = tables;
  const [last] = yield* read
    .select({ counter: days.counter })
    .from(days)
    .where(and(eq(days.serviceId, serviceId), eq(days.metric, metric), isNotNull(days.counter)))
    .orderBy(desc(days.day))
    .limit(1);
  if (last === undefined || Predicate.isNull(last.counter)) return 0;
  return told >= last.counter ? told - last.counter : told;
});

/** Keeps a reading. Of what is there the latest of a day counts, of what goes through all of it. */
const keep = Effect.fnUntraced(function* (serviceId: ServiceId, { metric, quota, told }: Reading) {
  const writer = yield* Writer;
  const { now: readAt, today } = yield* Office;
  const { usageDays: days } = tables;
  // Whoever has waited for the account until its month was closed is told of by the first day of the next.
  const day = yield* openSince(serviceId, metric, today);
  const isSum = measures[metric].comesTo === "sum";
  const amount = isSum ? yield* since(serviceId, metric, told) : told;
  const counter = isSum ? told : null;
  yield* writer
    .insert(days)
    .values({ serviceId, metric, day, amount, counter, quota, readAt })
    .onConflictDoUpdate({
      target: [days.serviceId, days.metric, days.day],
      set: { amount: isSum ? sql`${days.amount} + ${amount}::bigint` : amount, counter, quota, readAt },
    });
});

/** What a meter that runs has come to, today included. */
export const toDate = Effect.fn("Metering.toDate")(function* (meter: Meter) {
  const { today } = yield* Office;
  return yield* statementOf(meter, CalendarDate.addDays(today, 1), { changes: false });
});

const standing = Effect.fnUntraced(function* (id: ServiceId) {
  return yield* Effect.forEach(yield* runningOf(id), (meter) =>
    Effect.map(toDate(meter), (statement) => ({ meter, statement })),
  );
});
type Standing = Effect.Success<ReturnType<typeof standing>>;

/** What the use of a service has cost in this month, also with a plan that it had before. */
const costOf = Effect.fnUntraced(function* (serviceId: ServiceId, running: Standing) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { meters } = tables;
  const [closed] = yield* read
    .select({ amount: sum(meters.amount).mapWith(globalThis.Number) })
    .from(meters)
    .where(and(eq(meters.serviceId, serviceId), gte(meters.startsOn, CalendarDate.addMonths(today, 0, 1))));
  return Amount.sumAll([
    Amount.Amount.make(closed?.amount ?? 0),
    ...Array.map(running, ({ statement }) => sumOf(statement)),
  ]);
});

/** Tells the customer once of each share of what is included that is used up. */
const warn = Effect.fnUntraced(function* ({ meter, statement }: Standing[number]) {
  const { customer } = yield* Account;
  const writer = yield* Writer;
  const { meters } = tables;
  const reached = warningFor(statement);
  if (reached === meter.warned) return;
  yield* writer.update(meters).set({ warned: reached }).where(eq(meters.id, meter.id));
  if (Predicate.isNotNull(reached) && reached > (meter.warned ?? 0)) {
    yield* mailCustomer(customer.id, { _tag: "UsageWarning", meterId: meter.id, percent: reached });
  }
});

/** Tells the customer once in a month that the limit that they have set is reached, or stops the service, which tells them too. */
const heedLimit = Effect.fnUntraced(function* (
  { customerId, id, limitReachedOn, usageLimit }: Metered,
  cost: Amount.Amount,
) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const { services } = tables;
  const isTold = Predicate.isNotNull(limitReachedOn) && nextMonth(limitReachedOn) > today;
  if (Predicate.isNull(usageLimit) || cost < usageLimit.amount || isTold) return;
  yield* writer.update(services).set({ limitReachedOn: today }).where(eq(services.id, id));
  yield* usageLimit.stops
    ? provision(id, "suspendLimit")
    : mailCustomer(customerId, { _tag: "UsageLimitReached", serviceId: id });
});

const watch = Effect.fnUntraced(function* (service: Metered) {
  const running = yield* standing(service.id);
  yield* Effect.forEach(running, warn, { discard: true });
  yield* heedLimit(service, yield* costOf(service.id, running));
});

/** Whether the use of a service has come to what its customer has decided that it may cost, and is to stop then. */
export const isStopped = Effect.fn("Metering.isStopped")(function* (id: ServiceId) {
  const { usageLimit } = yield* known(find(id));
  return (
    Predicate.isNotNull(usageLimit) && usageLimit.stops && (yield* costOf(id, yield* standing(id))) >= usageLimit.amount
  );
});

const take = Effect.fnUntraced(function* (service: Metered, usage: Usage) {
  const writer = yield* Writer;
  const { unreadServices } = tables;
  const { id } = service;
  yield* turn(service);
  yield* Effect.forEach(readingsIn(usage), (told) => keep(id, told), { discard: true });
  yield* writer.delete(unreadServices).where(eq(unreadServices.serviceId, id));
  yield* watch(service);
});

/**
 * Keeps what a panel says that a service uses. Its counters say the same again
 * if they are asked twice, so nothing is counted twice by that.
 */
export const record = Effect.fn("Metering.record")(function* (id: ServiceId, usage: Usage) {
  const service = yield* serviceOf(id);
  // It may have ended while its panel was asked.
  if (isLiveService(service.status)) yield* take(service, usage);
});

/** Keeps what staff or another program say that a service uses. */
export const report = Effect.fn("Metering.report")(function* (id: ServiceId, usage: Usage) {
  const service = yield* serviceOf(id);
  if (!isLiveService(service.status)) return yield* refuse("service_not_active");
  return yield* take(service, usage);
});

/** Decides what the use of a service may cost in a month. */
export const setLimit = Effect.fn("Metering.setLimit")(function* (id: ServiceId, usageLimit: UsageLimit | null) {
  const writer = yield* Writer;
  const { services } = tables;
  yield* serviceOf(id);
  yield* writer.update(services).set({ usageLimit, limitReachedOn: null }).where(eq(services.id, id));
  const service = yield* serviceOf(id);
  if (service.suspension?._tag === "Limit") yield* provision(id, "unsuspendLimit");
  yield* watch(service);
});

/** The condition that a meter came to something which no invoice bills. A line that was withdrawn bills nothing. */
export const isUnbilled = (
  { amount, id }: Pick<typeof tables.meters, "amount" | "id">,
  read: Pick<Database["Service"]["read"], "select">,
) => {
  const { invoiceItems: items } = tables;
  const billed = read
    .select({ one: sql`1` })
    .from(items)
    .where(and(eq(items.meterId, id), ne(items.standing, "withdrawn")));
  return sql`${gt(amount, Amount.zero)} and ${notExists(billed)}`;
};

/** Whether the account has used something that its next invoice bills. */
export const isNext = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.meters.findFirst({
    where: { service: { customerId: customer.id }, RAW: (meters) => isUnbilled(meters, read) },
    columns: { id: true },
  });
  return found !== undefined;
}).pipe(Effect.withSpan("Metering.isNext"));

/** Lets go what an account has used and no invoice bills. */
export const letGo = Effect.gen(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { meters, services } = tables;
  const own = writer.select({ id: services.id }).from(services).where(eq(services.customerId, customer.id));
  yield* writer
    .delete(meters)
    .where(and(inArray(meters.serviceId, own), or(isNull(meters.endsOn), isUnbilled(meters, writer))));
}).pipe(Effect.withSpan("Metering.letGo"));

/** What a closed meter has, which the database sees to. */
const sumUp = ({ endsOn, statement }: Pick<Meter, "endsOn" | "statement">) =>
  Option.match(Option.all({ endsOn: Option.fromNullOr(endsOn), statement: Option.fromNullOr(statement) }), {
    onNone: () => Effect.die("The meter still counts"),
    onSome: Effect.succeed,
  });

/**
 * The lines for what the account has used, once the month is over, the plan
 * has changed or the service has ended. They show how the sums come about.
 */
export const dueToday = Effect.gen(function* () {
  const { read } = yield* Database;
  const { currency, customer } = yield* Account;
  const wording = yield* accountWording;
  const { format, messages, translate } = wording;
  const open = yield* read.query.meters.findMany({
    where: { service: { customerId: customer.id }, RAW: (meters) => isUnbilled(meters, read) },
    with: { product: true, service: true },
    orderBy: { startsOn: "asc", serviceId: "asc", metric: "asc" },
  });
  return yield* Effect.forEach(
    open,
    Effect.fnUntraced(function* (meter) {
      const { id: meterId, metric, product, quantity, service, startsOn } = meter;
      const { endsOn, statement } = yield* sumUp(meter);
      const { charges, included, part, used } = statement;
      const { comesTo } = measures[metric];
      const what = named(wording, translate(product.name), { domain: service.domain, quantity });
      const period = { start: startsOn, end: endsOn };
      const line: Invoices.Line = {
        kind: "usage",
        meterId,
        description: Array.join(
          [
            during(wording, messages.invoice.usage(messages.vocabulary.metric[metric], what), period),
            messages.invoice.used[comesTo](
              format.quantity(used ?? Quantity.make(0)),
              included === 0 ? null : format.quantity(included),
            ),
            ...Array.map(charges, (charge) =>
              messages.invoice.charged(
                format.quantity(charge.quantity),
                format.unitPrice(charge.price, currency),
                comesTo === "average" && part.days < part.of
                  ? `${format.number(part.days)}/${format.number(part.of)}`
                  : null,
                format.money({ amount: charge.amount, currency }),
              ),
            ),
          ],
          "\n· ",
        ),
        amount: sumOf(statement),
        taxable: product.taxable,
        period,
      };
      return line;
    }),
  );
}).pipe(Effect.withSpan("Metering.dueToday"));

/** How long customers see what was counted. */
const seenMonths = 12;

const shown = ({ id, metric, startsOn: from }: Meter, statement: Statement) =>
  Effect.map(accountMoney(sumOf(statement)), (cost) => ({ id, metric, from, statement, cost }));

/** What a service uses of what is paid for by how much of it is used, and what it used. */
export const overview = Effect.fn("Metering.overview")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { usageLimit: limit } = yield* serviceOf(id);
  const running = yield* standing(id);
  const past = yield* read.query.meters.findMany({
    where: {
      serviceId: id,
      endsOn: { isNotNull: true },
      startsOn: { gte: CalendarDate.addMonths(today, -seenMonths, 1) },
    },
    with: { lines: { where: { standing: { ne: "withdrawn" } }, with: { invoice: ofInvoice } } },
    orderBy: { startsOn: "desc", metric: "asc" },
  });
  return {
    running: yield* Effect.forEach(
      running,
      Effect.fnUntraced(function* ({ meter, statement }) {
        return { ...(yield* shown(meter, statement)), tariff: yield* tariffOf(meter) };
      }),
    ),
    past: yield* Effect.forEach(
      past,
      Effect.fnUntraced(function* ({ lines: [line], ...meter }) {
        const { endsOn, statement } = yield* sumUp(meter);
        const until = CalendarDate.addDays(endsOn, -1);
        return { ...(yield* shown(meter, statement)), until, invoice: line === undefined ? null : line.invoice };
      }),
    ),
    cost: yield* accountMoney(yield* costOf(id, running)),
    limit,
  } satisfies ServiceUse;
});

/** Whether something that a service uses is being counted. */
export const isCounted = Effect.fn("Metering.isCounted")(function* (id: ServiceId) {
  return Array.isReadonlyArrayNonEmpty(yield* runningOf(id));
});
