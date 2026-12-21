/** How many there are left of products that there are not without end. */
import { and, isNotNull, type SQL, sql } from "drizzle-orm";
import { Array, Effect, Number, Order, Record, Struct } from "effect";

import type { ProductId } from "#domain/Ids";

import { Writer } from "./database/Database.ts";
import { products } from "./database/schema/index.ts";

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

/** Takes products off the stock. The database refuses to take more than there is. */
export const take = (counted: ReadonlyArray<Counted>) =>
  move(counted, (quantity) => sql`${products.stock} - ${quantity}`);

/** Takes off what was paid for already, although others may have had the last of it in the meantime. */
export const takeLast = (counted: ReadonlyArray<Counted>) =>
  move(counted, (quantity) => sql`greatest(${products.stock} - ${quantity}, 0)`);

/** Puts back what was ordered and not delivered. */
export const giveBack = (counted: ReadonlyArray<Counted>) =>
  move(counted, (quantity) => sql`${products.stock} + ${quantity}`);
