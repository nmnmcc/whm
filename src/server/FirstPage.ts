/** What the first page of the staff shows besides the numbers: how it is arranged, a picture of the business, and who is here. */
import { and, desc, eq, gt, isNotNull, isNull, max, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Number, Option, pipe, Struct } from "effect";

import { grants } from "#domain/Access";
import * as Amount from "#domain/Amount";
import {
  type Arrangement,
  completed,
  needsOfPart,
  type OnlineCustomers,
  type Step,
  stepsShown,
  type Trend,
} from "#domain/Arrangement";
import * as CalendarDate from "#domain/CalendarDate";
import { convert } from "#domain/Money";

import * as Currencies from "./Currencies.ts";
import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, Office } from "./Operation.ts";
import { within } from "./ReportQueries.ts";
import { self } from "./Staff.ts";

const { admins, currencies, customerGroups, customers, invoices, orders, sessions, transactions } = tables;

/** Only the parts that they may see, so that no name stands above nothing. */
export const arrangement = Effect.gen(function* () {
  const { read } = yield* Database;
  const { id, permissions } = yield* self;
  const { overview } = yield* asked(read.query.admins.findFirst({ where: { id }, columns: { overview: true } }));
  const parts = Array.filter(completed(overview), ({ part }) => {
    const needed = needsOfPart[part];
    return needed === "any" || grants(permissions, needed);
  });
  return { parts };
}).pipe(Effect.withSpan("FirstPage.arrangement"));

/** How somebody likes their own page is nobody else's business, so the log does not say it. */
export const arrange = Effect.fn("FirstPage.arrange")(function* (overview: Arrangement) {
  const writer = yield* Writer;
  const { id } = yield* self;
  yield* writer.update(admins).set({ overview }).where(eq(admins.id, id));
});

/** The first days of the steps that are shown. The last one has begun and is not over. */
const beginnings = (step: Step, today: CalendarDate.CalendarDate): Array.NonEmptyArray<CalendarDate.CalendarDate> =>
  Array.makeBy(stepsShown[step], (index) => {
    const ago = index + 1 - stepsShown[step];
    return step === "day"
      ? CalendarDate.addDays(today, ago)
      : step === "month"
        ? CalendarDate.addMonths(today, ago, 1)
        : CalendarDate.startOfYear(CalendarDate.addYears(today, ago));
  });

export const trend = Effect.fn("FirstPage.trend")(function* (step: Step) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const own = yield* Currencies.standard;
  const steps = beginnings(step, today);
  const zone = DateTime.zoneToString(settings.timeZone);
  const period = { from: Array.headNonEmpty(steps), until: today, zone };
  const beginning = (moment: typeof orders.createdAt | typeof transactions.createdAt) =>
    sql<CalendarDate.CalendarDate>`date_trunc(${sql.raw(`'${step}'`)}, ${moment} at time zone ${zone})::date::text`;
  const { ordered, paid } = yield* Effect.all(
    {
      ordered: read
        .select({ from: beginning(orders.createdAt).as("from"), count: sql`count(*)`.mapWith(globalThis.Number) })
        .from(orders)
        .where(within(orders.createdAt, period))
        .groupBy(sql`1`),
      paid: read
        .select({
          from: beginning(transactions.createdAt).as("from"),
          currency: { code: currencies.code, decimals: currencies.decimals, rate: currencies.rate },
          amount: sql`sum(${transactions.amount})`.mapWith(transactions.amount),
        })
        .from(transactions)
        .innerJoin(invoices, eq(invoices.id, transactions.invoiceId))
        .innerJoin(customers, eq(customers.id, invoices.customerId))
        .innerJoin(currencies, eq(currencies.code, customers.currency))
        .where(within(transactions.createdAt, period))
        .groupBy(sql`1`, currencies.code),
    },
    { concurrency: 2 },
  );
  return {
    step,
    points: Array.map(steps, (from) => ({
      from,
      orders: pipe(
        ordered,
        Array.filter((one) => one.from === from),
        Array.map(Struct.get("count")),
        Number.sumAll,
      ),
      income: {
        amount: pipe(
          paid,
          Array.filter((one) => one.from === from),
          Array.map(({ amount, currency }) => convert(amount, currency, own)),
          Amount.sumAll,
        ),
        currency: Struct.pick(own, ["code", "decimals"]),
      },
    })),
    isConverted: Array.some(paid, ({ currency }) => currency.code !== own.code),
  } satisfies Trend;
});

/** Whoever asked for something in this time is taken to be still there. */
const present = Effect.map(DateTime.now, DateTime.subtractDuration(Duration.minutes(15)));

/** How many of those who are here are named. */
const named = 8;

/** Staff who act for a customer are not that customer. */
export const onlineCustomers = Effect.gen(function* () {
  // Sessions do not tell that they are used, so this is asked each time.
  yield* beyond;
  const { read } = yield* Database;
  const here = read.$with("here").as(
    read
      .select({ id: sessions.customerId, seenAt: max(sessions.seenAt).as("seen_at") })
      .from(sessions)
      .where(and(isNotNull(sessions.customerId), isNull(sessions.adminId), gt(sessions.seenAt, yield* present)))
      .groupBy(sessions.customerId),
  );
  const found = yield* read
    .with(here)
    .select({
      customer: { id: customers.id, name: customers.name },
      group: { name: customerGroups.name, hue: customerGroups.hue },
      seenAt: sql`${here.seenAt}`.mapWith(sessions.seenAt),
      count: sql`count(*) over ()`.mapWith(globalThis.Number),
    })
    .from(here)
    .innerJoin(customers, eq(customers.id, here.id))
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .orderBy(desc(here.seenAt))
    .limit(named);
  return {
    count: Option.match(Array.head(found), { onNone: () => 0, onSome: Struct.get("count") }),
    latest: Array.map(found, ({ customer, group, seenAt }) => ({ customer: { ...customer, group }, seenAt })),
  } satisfies OnlineCustomers;
}).pipe(Effect.withSpan("FirstPage.onlineCustomers"));

/** The staff who are here, as everybody in an office sees who else is. */
export const onlineStaff = Effect.gen(function* () {
  yield* beyond;
  const { read } = yield* Database;
  const seenAt = sql`max(${sessions.seenAt})`.mapWith(sessions.seenAt);
  return yield* read
    .select({ id: admins.id, name: admins.name, seenAt })
    .from(sessions)
    .innerJoin(admins, eq(admins.id, sessions.adminId))
    .where(gt(sessions.seenAt, yield* present))
    .groupBy(admins.id)
    .orderBy(admins.name);
}).pipe(Effect.withSpan("FirstPage.onlineStaff"));
