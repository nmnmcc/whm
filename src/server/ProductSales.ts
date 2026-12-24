/** What products bring in: at which prices they are had, what comes of that in a month, and how many are new. */
import { and, count, countDistinct, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Array, Effect, HashMap, Option, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { isRecurring as recurs } from "#domain/Cycle";
import type { ProductId } from "#domain/Ids";
import type { ProductIncomes, ProductMatches, ProductSales } from "#domain/Products";
import { LiveServiceStatus } from "#domain/Vocabulary";

import * as Currencies from "./Currencies.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, Office } from "./Operation.ts";
import { isRecurring, itemTaxable, monthly, worth } from "./ReportQueries.ts";
import * as Taxes from "./Taxes.ts";

const { currencies, customers, prices, products, services } = tables;

/** The services that are paid for again and again, by their product and what is agreed for them. */
const agreed = Effect.fnUntraced(function* (id?: ProductId) {
  const { read } = yield* Database;
  const isListed = sql<boolean>`coalesce(${prices.price} * ${services.quantity} = ${services.recurringAmount}, false)`;
  return yield* read
    .select({
      productId: products.id,
      amount: services.recurringAmount,
      code: currencies.code,
      decimals: currencies.decimals,
      cycle: services.cycle,
      isListed,
      services: count(),
      /** In the default currency, for a month. */
      worth: sql`sum(${worth(monthly(services, itemTaxable, { relieved: yield* Taxes.relieved }))})`.mapWith(Number),
    })
    .from(services)
    .innerJoin(products, eq(products.id, services.productId))
    .innerJoin(customers, eq(customers.id, services.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .leftJoin(tables.customerGroups, eq(tables.customerGroups.id, customers.groupId))
    .leftJoin(
      prices,
      and(
        eq(prices.productId, services.productId),
        eq(prices.currency, customers.currency),
        eq(prices.cycle, services.cycle),
      ),
    )
    .where(and(isRecurring(services), id === undefined ? undefined : eq(products.id, id)))
    .groupBy(products.id, services.recurringAmount, currencies.code, services.cycle, isListed)
    .orderBy(desc(count()), services.recurringAmount);
});

/** An amount in the default currency. */
export const inOwn = Effect.map(Currencies.standard, ({ code, decimals }) => (worthOf: number) => ({
  amount: Amount.Amount.make(Math.round(worthOf * 10 ** decimals)),
  currency: { code, decimals },
}));

/** What each product brings in, and all of them together. Those that bring nothing are left out. */
export const incomes = Effect.gen(function* () {
  const money = yield* inOwn;
  const each = Array.reduce(
    yield* agreed(),
    HashMap.empty<ProductId, { worth: number; services: number }>(),
    (all, line) =>
      HashMap.modifyAt(all, line.productId, (known) => {
        const before = Option.getOrElse(known, () => ({ worth: 0, services: 0 }));
        return Option.some({ worth: before.worth + line.worth, services: before.services + line.services });
      }),
  );
  return {
    income: money(Array.reduce(HashMap.toValues(each), 0, (sum, { worth: own }) => sum + own)),
    products: Array.map(HashMap.toEntries(each), ([id, { services: active, worth: own }]) => ({
      id,
      services: active,
      income: money(own),
    })),
  } satisfies ProductIncomes;
}).pipe(Effect.withSpan("ProductSales.incomes"));

/** So many months are told of, with that of today. */
const months = 12;

/** How a product sells. */
export const view = Effect.fn("ProductSales.view")(function* (id: ProductId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  yield* asked(read.query.products.findFirst({ where: { id }, columns: { id: true } }));
  const money = yield* inOwn;
  const lines = yield* agreed(id);
  const first = CalendarDate.addMonths(today, 1 - months, 1);
  const month = sql<string>`date_trunc('month', ${services.registeredOn})::date::text`;
  const begun = yield* read
    .select({ month, services: count() })
    .from(services)
    .where(and(eq(services.productId, id), gte(services.registeredOn, first)))
    .groupBy(month);
  return {
    prices: Array.flatMap(lines, ({ amount, code, cycle, decimals, isListed, services: active, worth: own }) =>
      recurs(cycle)
        ? [
            {
              price: { amount: Amount.Amount.make(amount), currency: { code, decimals } },
              cycle,
              isListed,
              services: active,
              income: money(own),
            },
          ]
        : [],
    ),
    services: Array.reduce(lines, 0, (sum, line) => sum + line.services),
    income: money(Array.reduce(lines, 0, (sum, line) => sum + line.worth)),
    months: Array.makeBy(months, (index) => {
      const start = CalendarDate.addMonths(first, index, 1);
      return {
        month: start,
        services: Option.match(
          Array.findFirst(begun, (one) => one.month === start),
          { onNone: () => 0, onSome: Struct.get("services") },
        ),
      };
    }),
  } satisfies ProductSales;
});

/** How much what goes with a product is used. */
export const matches = Effect.fn("ProductSales.matches")(function* (id: ProductId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  yield* asked(read.query.products.findFirst({ where: { id }, columns: { id: true } }));
  const { upgrades } = tables;
  const since = CalendarDate.startOfYear(today);
  const isLive = inArray(services.status, LiveServiceStatus.literals);
  const isOfProduct = and(eq(services.productId, id), isLive);
  const addon = alias(services, "addon");
  const had = yield* read
    .select({ id: addon.productId, services: countDistinct(services.id) })
    .from(services)
    .innerJoin(addon, eq(addon.parentId, services.id))
    .where(and(isOfProduct, inArray(addon.status, LiveServiceStatus.literals)))
    .groupBy(addon.productId);
  const changes = yield* read
    .select({ id: upgrades.productId, changes: count() })
    .from(upgrades)
    .where(and(eq(upgrades.previousProductId, id), ne(upgrades.productId, id), gte(upgrades.appliedOn, since)))
    .groupBy(upgrades.productId);
  return {
    services: yield* read.$count(services, isOfProduct),
    addons: Array.flatMap(had, ({ id: addonId, services: having }) =>
      Predicate.isNull(addonId) ? [] : [{ id: addonId, services: having }],
    ),
    since,
    changes,
  } satisfies ProductMatches;
});
