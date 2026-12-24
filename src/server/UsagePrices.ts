/** What products cost by how much is used of them: what staff set, and what a customer agrees to. */
import { and, eq, notInArray } from "drizzle-orm";
import { Array, Effect, Option, pipe, Predicate, Record, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { ProductId } from "#domain/Ids";
import { type Tariff, tariffFor, UnitPrice, type UsageOffer, type UsagePrices } from "#domain/Metering";
import { convert } from "#domain/Money";
import type { CurrencyCode } from "#domain/Text";

import { logged } from "./Catalog.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { asked, known, Office } from "./Operation.ts";
import type { Buyer } from "./Pricing.ts";

const find = Effect.fnUntraced(function* (productId: ProductId) {
  const { read } = yield* Database;
  const found = yield* read.query.usageTerms.findMany({
    where: { productId },
    with: { prices: { orderBy: { fromQuantity: "asc", currency: "asc" } } },
    orderBy: { metric: "asc" },
  });
  // None is without prices, as both are saved together.
  return Array.flatMap(found, ({ prices, ...terms }) =>
    Array.isReadonlyArrayNonEmpty(prices) ? [{ ...terms, prices }] : [],
  );
});
type Terms = Effect.Success<ReturnType<typeof find>>[number];

/** The prices of each step, the lowest first. */
const stepsOf = ({ prices }: Terms) =>
  pipe(
    Array.groupWith(prices, (one, other) => one.fromQuantity === other.fromQuantity),
    Array.map((step) => ({
      from: step[0].fromQuantity,
      prices: Record.fromIterableWith(step, ({ currency, price }) => [currency, price]),
    })),
  );

const free: UsagePrices = { disk: null, traffic: null };

/** What a product costs by use, as staff have set it. */
export const view = Effect.fn("UsagePrices.view")(function* (id: ProductId) {
  const { read } = yield* Database;
  yield* asked(read.query.products.findFirst({ where: { id }, columns: { id: true } }));
  return Array.reduce(yield* find(id), free, (prices, terms): UsagePrices => {
    const steps = stepsOf(terms);
    return { ...prices, [terms.metric]: { ...Struct.pick(terms, ["included", "scheme"]), steps } };
  });
});

/**
 * Sets what a product costs by use. What is counted already keeps its prices
 * until the month is over.
 */
export const save = Effect.fn("UsagePrices.save")(function* (id: ProductId, input: UsagePrices) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { today: introducedOn } = yield* Office;
  const { usagePrices, usageTerms } = tables;
  const product = yield* asked(read.query.products.findFirst({ where: { id }, columns: { name: true } }));
  const { code } = yield* Currencies.standard;
  const paid = Array.flatMap(Record.toEntries(input), ([metric, terms]) =>
    Predicate.isNull(terms) ? [] : [{ metric, ...terms }],
  );
  if (!Array.every(paid, ({ steps }) => Array.every(steps, ({ prices }) => Record.has(prices, code)))) {
    return yield* refuse("usage_price_missing");
  }
  yield* writer.delete(usageTerms).where(
    and(
      eq(usageTerms.productId, id),
      notInArray(
        usageTerms.metric,
        Array.map(paid, ({ metric }) => metric),
      ),
    ),
  );
  yield* writer.delete(usagePrices).where(eq(usagePrices.productId, id));
  yield* Effect.forEach(
    paid,
    Effect.fnUntraced(function* ({ included, metric, scheme, steps }) {
      yield* writer
        .insert(usageTerms)
        .values({ productId: id, metric, included, scheme, introducedOn })
        .onConflictDoUpdate({ target: [usageTerms.productId, usageTerms.metric], set: { included, scheme } });
      yield* writer.insert(usagePrices).values(
        Array.flatMap(steps, ({ from: fromQuantity, prices }) =>
          Array.map(Record.toEntries(prices), ([currency, price]) => ({
            productId: id,
            metric,
            fromQuantity,
            currency,
            price,
          })),
        ),
      );
    }),
    { discard: true },
  );
  return yield* logged("RecordSaved", "product", product.name);
});

/** What is agreed about the use of a product in the currency of a customer. */
export interface Offered extends Pick<Terms, "introducedOn" | "metric" | "productId"> {
  readonly tariff: Tariff;
}

/** A price is what staff have set for the currency, or else what the one in the default currency is worth today. */
export const tariffsOf = Effect.fn("UsagePrices.tariffsOf")(function* (id: ProductId, currency: CurrencyCode) {
  const { read } = yield* Database;
  const own = yield* Currencies.standard;
  const other = yield* known(read.query.currencies.findFirst({ where: { code: currency } }));
  const priceIn = ({ prices }: ReturnType<typeof stepsOf>[number]) => {
    return pipe(
      Record.get(prices, currency),
      Option.orElse(() =>
        // Both have as many decimals more than their currencies.
        Option.map(Record.get(prices, own.code), (price) =>
          UnitPrice.make(convert(Amount.Amount.make(price), own, other)),
        ),
      ),
      Option.getOrUndefined,
      // Every step has a price in the default currency.
      (price) => known(Effect.succeed(price)),
    );
  };
  return yield* Effect.forEach(
    yield* find(id),
    Effect.fnUntraced(function* (terms) {
      const steps = yield* Effect.forEach(stepsOf(terms), (step) =>
        Effect.map(priceIn(step), (price) => ({ from: step.from, price })),
      );
      return {
        ...Struct.pick(terms, ["introducedOn", "metric", "productId"]),
        tariff: { ...Struct.pick(terms, ["included", "scheme"]), steps },
      } satisfies Offered;
    }),
  );
});

/** What somebody pays for the use of a product who orders it now. */
export const offersFor = Effect.fn("UsagePrices.offersFor")(function* (
  { id, taxable }: Pick<typeof tables.products.$inferSelect, "id" | "taxable">,
  { currency, terms }: Pick<Buyer, "currency" | "terms">,
) {
  return Array.map(yield* tariffsOf(id, currency), ({ metric, tariff }) => ({
    metric,
    tariff: tariffFor(tariff, terms, { taxable }),
  })) satisfies ReadonlyArray<UsageOffer>;
});
