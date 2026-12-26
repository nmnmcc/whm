/** How many there are left of products that there are not without end. */
import { and, inArray, isNotNull, type SQL, sql } from "drizzle-orm";
import { Array, Effect, Number, Order, Record, Struct } from "effect";

import type { ProductId, StockWaitId } from "#domain/Ids";

import { Database, Writer } from "./database/Database.ts";
import { products, stockWaits } from "./database/schema/index.ts";

/** So many of a product. One of none of the products is in no stock. */
export interface Counted {
  readonly productId: ProductId | null;
  readonly quantity: number;
}

/** Changes the stock of each product once, always in the same order, so that no two orders wait for each other. */
const move = Effect.fnUntraced(function* (counted: ReadonlyArray<Counted>, left: (quantity: number) => SQL) {
  const writer = yield* Writer;
  const quantities = Array.sort(
    Record.toEntries(
      Record.map(
        Array.groupBy(
          Array.flatMap(counted, ({ productId, quantity }) => (productId === null ? [] : [{ productId, quantity }])),
          Struct.get("productId"),
        ),
        (same) => Number.sumAll(Array.map(same, Struct.get("quantity"))),
      ),
    ),
    Order.mapInput(Order.String, ([id]: readonly [string, number]) => id),
  );
  yield* Effect.forEach(
    quantities,
    ([id, quantity]) =>
      writer
        .update(products)
        .set({ stock: left(quantity) })
        .where(and(sql`${products.id} = ${id}`, isNotNull(products.stock))),
    { discard: true },
  );
});

/** Has nobody else change the stock of some products, or who waits for them, always in the same order. */
export const lock = (ids: ReadonlyArray<ProductId>) =>
  Writer.use((writer) =>
    writer
      .select({ id: products.id })
      .from(products)
      .where(inArray(products.id, [...ids]))
      .orderBy(products.id)
      .for("no key update"),
  );

/** What is kept for whoever has waited for it, by the IDs of their waits. As long as it is, the database has it off the stock. */
const isKept = (ids: ReadonlyArray<StockWaitId>) =>
  and(inArray(stockWaits.id, [...ids]), isNotNull(stockWaits.keptUntil));

export const keptBy = Effect.fn("Stock.keptBy")(function* (ids: ReadonlyArray<StockWaitId>) {
  if (Array.isReadonlyArrayEmpty(ids)) return [];
  const { read } = yield* Database;
  return yield* read
    .select({ productId: stockWaits.productId, quantity: stockWaits.quantity })
    .from(stockWaits)
    .where(isKept(ids));
});

/** Takes products off the stock. The database refuses to take more than there is. */
export const take = (counted: ReadonlyArray<Counted>) =>
  move(counted, (quantity) => sql`${products.stock} - ${quantity}`);

/** The same for whoever orders something that was kept for them. It is on the stock again before they take it. */
export const takeKept = Effect.fn("Stock.takeKept")(function* (
  counted: ReadonlyArray<Counted>,
  ids: ReadonlyArray<StockWaitId>,
) {
  if (Array.isReadonlyArrayNonEmpty(ids)) {
    const writer = yield* Writer;
    const ordered = Array.flatMap(counted, ({ productId }) => Array.fromNullishOr(productId));
    yield* lock(ordered);
    const isTheirs = and(isKept(ids), inArray(stockWaits.productId, ordered));
    yield* writer.delete(stockWaits).where(isTheirs);
  }
  return yield* take(counted);
});

/** Takes off what was paid for already, although others may have had the last of it in the meantime. */
export const takeLast = (counted: ReadonlyArray<Counted>) =>
  move(counted, (quantity) => sql`greatest(${products.stock} - ${quantity}, 0)`);

/** Puts back what was ordered and not delivered. */
export const giveBack = (counted: ReadonlyArray<Counted>) =>
  move(counted, (quantity) => sql`${products.stock} + ${quantity}`);
