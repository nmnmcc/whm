/** What promotions bring in: how much orders with a code are worth, what was taken off, and what was ordered when. */
import { and, count, countDistinct, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import { Array, Effect, Predicate } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { Cycle } from "#domain/Cycle";
import type { ProductId, PromotionId } from "#domain/Ids";
import type { PromotionFilter, PromotionIncome, PromotionUse } from "#domain/Promotions";
import type { Extension } from "#domain/Text";
import { LiveServiceStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, Office } from "./Operation.ts";
import { inOwn } from "./ProductSales.ts";
import * as Promotions from "./Promotions.ts";
import { worth } from "./ReportQueries.ts";

const { currencies, customers, domains, invoices, orders, products, services } = tables;

/** The services and the domains that were ordered, as one table. */
const sold = Effect.map(Database, ({ read }) =>
  unionAll(
    read
      .select({
        orderId: services.orderId,
        productId: services.productId,
        extension: sql<Extension | null>`null::text`.as("extension"),
        cycle: sql<Cycle | null>`${services.cycle}::text`.as("cycle"),
        years: sql<number | null>`null::int`.as("years"),
        amount: services.firstAmount,
        off: services.firstDiscount,
      })
      .from(services),
    read
      .select({
        orderId: domains.orderId,
        productId: sql<ProductId | null>`null::uuid`.as("product_id"),
        extension: sql<Extension | null>`${domains.extension}`.as("extension"),
        cycle: sql<Cycle | null>`null::text`.as("cycle"),
        years: sql<number | null>`${domains.years}`.as("years"),
        amount: domains.firstAmount,
        off: domains.firstDiscount,
      })
      .from(domains),
  ).as("sold"),
);

/** What of an order counts as income: what is paid, or never had to be. */
const isPaid = or(isNull(orders.invoiceId), eq(invoices.status, "paid"));

/** What each promotion of a list has brought in and taken off. */
export const incomes = Effect.fn("PromotionSales.incomes")(function* (filter: PromotionFilter) {
  const { read } = yield* Database;
  const money = yield* inOwn;
  const lines = yield* sold;
  const found = yield* read
    .select({
      id: orders.promotionId,
      income: sql`sum(${worth(sql`${lines.amount}`)}) filter (where ${isPaid})`.mapWith(Number),
      off: sql`sum(${worth(sql`${lines.off}`)})`.mapWith(Number),
    })
    .from(orders)
    .innerJoin(lines, eq(lines.orderId, orders.id))
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .leftJoin(invoices, eq(invoices.id, orders.invoiceId))
    .where(and(Promotions.standing, inArray(orders.promotionId, yield* Promotions.chosen(filter))))
    .groupBy(orders.promotionId);
  return Array.flatMap(found, ({ id, income, off }) =>
    Predicate.isNull(id) ? [] : [{ id, income: money(income ?? 0), off: money(off ?? 0) }],
  ) satisfies ReadonlyArray<PromotionIncome>;
});

/** So many days are shown one by one. More of them are added up by months. */
const mostDays = 62;
/** So many months are shown, the latest ones. */
const mostMonths = 24;

/** The parts of the time in which a promotion was used, each with its orders. */
const spanOf = (
  used: ReadonlyArray<{ readonly day: CalendarDate.CalendarDate; readonly orders: number }>,
  { from, until }: { readonly from: CalendarDate.CalendarDate; readonly until: CalendarDate.CalendarDate },
): PromotionUse["span"] => {
  const days = CalendarDate.daysUntil(from, until) + 1;
  const step = days <= mostDays ? "day" : "month";
  const last = CalendarDate.addMonths(until, 0, 1);
  const starts =
    step === "day"
      ? Array.makeBy(days, (index) => CalendarDate.addDays(from, index))
      : Array.filter(
          Array.makeBy(mostMonths, (index) => CalendarDate.addMonths(last, index + 1 - mostMonths, 1)),
          (month) => !CalendarDate.isBefore(month, CalendarDate.addMonths(from, 0, 1)),
        );
  return {
    step,
    parts: Array.map(starts, (start, index) => {
      const next = starts[index + 1];
      return {
        from: start,
        orders: Array.reduce(used, 0, (sum, one) =>
          !CalendarDate.isBefore(one.day, start) && (next === undefined || CalendarDate.isBefore(one.day, next))
            ? sum + one.orders
            : sum,
        ),
      };
    }),
  };
};

/** What came of a promotion. */
export const use = Effect.fn("PromotionSales.use")(function* (id: PromotionId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { endsOn, startsOn } = yield* asked(
    read.query.promotions.findFirst({ where: { id }, columns: { endsOn: true, startsOn: true } }),
  );
  const money = yield* inOwn;
  const lines = yield* sold;
  const isMeant = and(Promotions.standing, eq(orders.promotionId, id));
  const used = yield* read
    .select({ day: orders.placedOn, orders: count() })
    .from(orders)
    .where(isMeant)
    .groupBy(orders.placedOn)
    .orderBy(orders.placedOn);
  const found = yield* read
    .select({
      product: products.name,
      extension: lines.extension,
      cycle: lines.cycle,
      years: lines.years,
      orders: countDistinct(orders.id),
      income: sql`coalesce(sum(${worth(sql`${lines.amount}`)}) filter (where ${isPaid}), 0)`.mapWith(Number),
      off: sql`sum(${worth(sql`${lines.off}`)})`.mapWith(Number),
    })
    .from(orders)
    .innerJoin(lines, eq(lines.orderId, orders.id))
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .leftJoin(invoices, eq(invoices.id, orders.invoiceId))
    .leftJoin(products, eq(products.id, lines.productId))
    .where(isMeant)
    .groupBy(products.id, lines.extension, lines.cycle, lines.years)
    .orderBy(desc(countDistinct(orders.id)), products.position, products.id, lines.extension, lines.cycle, lines.years);
  const total = (figure: "income" | "off") => money(Array.reduce(found, 0, (sum, one) => sum + one[figure]));
  // Its days say when it was used, and where it has none, the orders do.
  const from = CalendarDate.min(startsOn ?? used[0]?.day ?? today, used[0]?.day ?? today);
  const until = endsOn === null ? today : CalendarDate.min(endsOn, today);
  return {
    income: total("income"),
    off: total("off"),
    renewing: yield* read.$count(
      services,
      and(eq(services.promotionId, id), inArray(services.status, LiveServiceStatus.literals)),
    ),
    span: CalendarDate.isBefore(until, from) ? { step: "day", parts: [] } : spanOf(used, { from, until }),
    sold: Array.map(found, (one) => ({ ...one, income: money(one.income), off: money(one.off) })),
  } satisfies PromotionUse;
});
