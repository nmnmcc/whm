/** Products as they were from one time to the next. A new version is made whenever something is published of one. */
import { eq, max } from "drizzle-orm";
import { Array, Effect, Option, Order, Schema } from "effect";

import { monthsOf } from "#domain/Cycle";
import type { ProductId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import type { Prices } from "#domain/Prices";
import { Payment, pricesOf, type ProductVersion } from "#domain/Products";
import type { ProductStatus } from "#domain/Vocabulary";

import { actingAdmin } from "./Actor.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import { productVersions } from "./database/schema/index.ts";
import { asked, Office } from "./Operation.ts";
import { differing, type Written } from "./ProductDrafts.ts";

/** A product at a time, with its parts as they are kept. */
export interface Edition {
  readonly status: ProductStatus;
  readonly parts: Written;
}

/** Keeps a product as it is now, if it is another than before. Nobody has seen a draft, so that it is never kept. */
export const keep = Effect.fn("ProductVersions.keep")(function* (
  productId: ProductId,
  before: Edition | null,
  { parts: value, status }: Edition,
) {
  if (status === "draft") return;
  const isFirst = before === null || before.status === "draft";
  const parts = isFirst ? [] : differing(before.parts, value);
  if (!isFirst && Array.isReadonlyArrayEmpty(parts) && before.status === status) return;
  const writer = yield* Writer;
  const { now: publishedAt } = yield* Office;
  const adminId = yield* actingAdmin;
  const [last] = yield* writer
    .select({ number: max(productVersions.number) })
    .from(productVersions)
    .where(eq(productVersions.productId, productId));
  yield* writer
    .insert(productVersions)
    .values({ productId, number: (last?.number ?? 0) + 1, status, parts: [...parts], value, adminId, publishedAt });
});

const lengthOf = ({ cycle }: Prices[number]): number => (cycle === "onetime" ? 0 : monthsOf(cycle));

const shortestFirst = Order.mapInput(Order.Number, lengthOf);

const readPayment = Schema.decodeUnknownOption(Schema.Struct({ payment: Schema.toCodecJson(Payment) }));

/** What a product cost for the shortest time, as far as it can still be read. */
const priceIn = (value: Schema.Json, currency: Currency): ProductVersion["price"] => {
  const prices = Option.match(readPayment(value), {
    onNone: (): Prices => [],
    onSome: ({ payment }) => pricesOf(payment),
  });
  const own = Array.filter(prices, (price) => price.currency === currency.code);
  return Option.match(Array.head(Array.sort(own, shortestFirst)), {
    onNone: () => null,
    onSome: ({ cycle, price: amount }) => ({ cycle, amount: { amount, currency } }),
  });
};

/** All versions of a product, the newest first. */
export const list = Effect.fn("ProductVersions.list")(function* (id: ProductId) {
  const { read } = yield* Database;
  yield* asked(read.query.products.findFirst({ where: { id }, columns: { id: true } }));
  const { code, decimals } = yield* Currencies.standard;
  const rows = yield* read.query.productVersions.findMany({
    where: { productId: id },
    with: { admin: { columns: { name: true } } },
    orderBy: { number: "desc" },
  });
  return Array.map(rows, ({ admin, number, parts, publishedAt, status, value }): ProductVersion => ({
    number,
    status,
    parts,
    price: priceIn(value, { code, decimals }),
    admin: admin?.name ?? null,
    publishedAt,
  }));
});
