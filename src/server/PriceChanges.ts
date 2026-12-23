/** New prices for what customers have already, many at once. */
import { and, type Column, count, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { Array, Effect, Number, Order, pipe, Predicate, Record, Struct } from "effect";

import { Amount } from "#domain/Amount";
import type { Agreed } from "#domain/Discount";
import {
  changed,
  type PriceChange,
  type PriceChangeChoices,
  type PriceChangeOrder,
  type PriceChangePreview,
  PricedServiceStatus,
  Repriced,
} from "#domain/PriceChanges";
import { OpenDomainStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { audit } from "./Operation.ts";

const { customers, domains, services } = tables;

/** What can be chosen. */
export const choices = Effect.gen(function* () {
  const { read } = yield* Database;
  return {
    products: yield* read.query.products.findMany({
      columns: { id: true, name: true },
      orderBy: { position: "asc", id: "asc" },
    }),
    extensions: Array.map(
      yield* read.query.tlds.findMany({ columns: { tld: true }, orderBy: { position: "asc", tld: "asc" } }),
      Struct.get("tld"),
    ),
    currencies: yield* read.query.currencies.findMany({
      columns: { code: true, decimals: true },
      orderBy: { isDefault: "desc", code: "asc" },
    }),
  } satisfies PriceChangeChoices;
}).pipe(Effect.withSpan("PriceChanges.choices"));

/** A price of now with what it becomes. */
interface Step {
  readonly now: Agreed;
  readonly next: Agreed;
}

/** The price of each row after the steps, all of them at once, so that none is taken twice. */
const after = (price: Column, steps: ReadonlyArray<Step>) =>
  sql<Agreed>`case ${price} ${sql.join(
    Array.map(steps, ({ next, now }) => sql`when ${now}::bigint then ${next}::bigint`),
    sql` `,
  )} else ${price} end`;

/** A list of which nothing is chosen leaves nothing out. */
const oneOf = (column: Column, chosen: ReadonlyArray<number | string>) =>
  chosen.length === 0 ? undefined : inArray(column, [...chosen]);

/** The services or domains that a change is about: who has them, what they cost, and how that is changed. */
const about = ({ currency, of, present }: PriceChange, source: Pick<Writer["Service"], "select">) => {
  const usual = (owner: Column, price: Column) =>
    and(
      inArray(owner, source.select({ id: customers.id }).from(customers).where(eq(customers.currency, currency))),
      Predicate.isNull(present) ? gt(price, 0) : eq(price, present),
    );
  return Repriced.match(of, {
    Services: ({ cycles, products, statuses }) => {
      const { customerId, recurringAmount: now } = services;
      const where = and(
        usual(customerId, now),
        isNotNull(services.nextDue),
        oneOf(services.productId, products),
        oneOf(services.cycle, cycles),
        oneOf(services.status, statuses.length === 0 ? PricedServiceStatus.literals : statuses),
      );
      return {
        owners: source.select({ customerId }).from(services).where(where),
        prices: source.select({ customerId, now, count: count() }).from(services).where(where).groupBy(customerId, now),
        change: (writer: Writer["Service"], steps: ReadonlyArray<Step>) =>
          writer
            .update(services)
            .set({ recurringAmount: after(now, steps) })
            .where(where),
      };
    },
    Domains: ({ extensions, statuses, years }) => {
      const { customerId, recurringAmount: now } = domains;
      const where = and(
        usual(customerId, now),
        oneOf(domains.extension, extensions),
        oneOf(domains.years, years),
        oneOf(domains.status, statuses.length === 0 ? OpenDomainStatus.literals : statuses),
      );
      return {
        owners: source.select({ customerId }).from(domains).where(where),
        prices: source.select({ customerId, now, count: count() }).from(domains).where(where).groupBy(customerId, now),
        change: (writer: Writer["Service"], steps: ReadonlyArray<Step>) =>
          writer
            .update(domains)
            .set({ recurringAmount: after(now, steps) })
            .where(where),
      };
    },
  });
};

/** What gets another price: how many of each customer, with the price of now and the one after the change. */
const affected = Effect.fnUntraced(function* (change: PriceChange, source: Pick<Writer["Service"], "select">) {
  const found = yield* about(change, source).prices;
  return Array.filter(
    Array.map(found, (priced) => ({ ...priced, next: changed(change.price, priced.now) })),
    ({ next, now }) => now !== next,
  );
});

const isSamePrice = (self: Step, that: Step): boolean => self.now === that.now;

const countIn = (of: ReadonlyArray<{ readonly count: number }>): number =>
  Number.sumAll(Array.map(of, Struct.get("count")));

/** What a change would do. */
export const preview = Effect.fn("PriceChanges.preview")(function* (change: PriceChange) {
  const { read } = yield* Database;
  const currency = yield* read.query.currencies.findFirst({
    where: { code: change.currency },
    columns: { code: true, decimals: true },
  });
  if (currency === undefined) return yield* refuse("currency_not_offered");
  const found = yield* affected(change, read);
  const money = (agreed: Agreed) => ({ amount: Amount.make(agreed), currency });
  return {
    count: countIn(found),
    customers: new Set(Array.map(found, Struct.get("customerId"))).size,
    prices: pipe(
      Array.dedupeWith(found, isSamePrice),
      Array.map(({ next, now }) => ({
        now: money(now),
        next: money(next),
        count: countIn(Array.filter(found, (other) => other.now === now)),
      })),
      Array.sortWith((price) => -price.count, Order.Number),
    ),
  } satisfies PriceChangePreview;
});

/**
 * Changes the prices. All whom it concerns are locked first, in an order that
 * is always the same, so that nobody is invoiced in between and no two
 * changes wait for each other.
 */
export const make = Effect.fn("PriceChanges.make")(function* ({ change, count: expected }: PriceChangeOrder) {
  const writer = yield* Writer;
  const { change: reprice, owners } = about(change, writer);
  yield* writer
    .select({ id: customers.id })
    .from(customers)
    .where(inArray(customers.id, owners))
    .orderBy(customers.id)
    .for("update");
  const found = yield* affected(change, writer);
  if (countIn(found) !== expected) return yield* refuse("price_change_outdated");
  if (!Array.isReadonlyArrayNonEmpty(found)) return { count: 0 };
  yield* reprice(writer, Array.dedupeWith(found, isSamePrice));
  yield* Effect.forEach(
    Record.values(Array.groupBy(found, Struct.get("customerId"))),
    (own) => audit({ _tag: "PricesChanged", of: change.of._tag, count: countIn(own) }, own[0].customerId),
    { discard: true },
  );
  return { count: expected };
});
