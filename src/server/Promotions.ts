/** Discounts for a code: what staff see and change of them. `Pricing.ts` says when one can be used. */
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { Array, Effect, Struct } from "effect";

import type { PromotionId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { PromotionFilter, PromotionInput, PromotionView } from "#domain/Promotions";
import { OrderStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import { orders, promotionProducts, promotions } from "./database/schema/index.ts";
import { matching, searchable } from "./database/Search.ts";
import { asked, audit, first, known } from "./Operation.ts";

/** The orders that count as a use of a promotion: those that were not withdrawn. */
export const standing = inArray(orders.status, OrderStatus.pick(["pending", "active"]).literals);

/** The promotions that match, the newest first. */
export const list = Effect.fn("Promotions.list")(function* ({ before, search }: PromotionFilter) {
  const { read } = yield* Database;
  const found = yield* read
    .select({
      id: promotions.id,
      code: promotions.code,
      discount: promotions.discount,
      startsOn: promotions.startsOn,
      endsOn: promotions.endsOn,
      uses: read.$count(orders, and(standing, eq(orders.promotionId, promotions.id))),
      maxUses: promotions.maxUses,
    })
    .from(promotions)
    .where(
      and(
        before === undefined ? undefined : lt(promotions.id, before),
        matching(search, searchable.promotion(promotions)),
      ),
    )
    .orderBy(desc(promotions.id))
    .limit(size + 1);
  return pageOf(found);
});

const finish = Effect.fnUntraced(function* (promotionId: PromotionId, { code, products }: PromotionInput) {
  const writer = yield* Writer;
  yield* writer.delete(promotionProducts).where(eq(promotionProducts.promotionId, promotionId));
  if (products.length > 0) {
    yield* writer.insert(promotionProducts).values(Array.map(products, (productId) => ({ promotionId, productId })));
  }
  yield* audit({ _tag: "RecordSaved", record: "promotion", name: code });
});

export const add = Effect.fn("Promotions.add")(function* (input: PromotionInput) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(promotions)
        .values(Struct.omit(input, ["products"]))
        .returning({ id: promotions.id }),
    ),
  );
  yield* finish(id, input);
  return id;
});

export const edit = Effect.fn("Promotions.edit")(function* (id: PromotionId, input: PromotionInput) {
  const writer = yield* Writer;
  yield* asked(
    first(
      writer
        .update(promotions)
        .set(Struct.omit(input, ["products"]))
        .where(eq(promotions.id, id))
        .returning({ id: promotions.id }),
    ),
  );
  yield* finish(id, input);
});

/** A promotion with everything that staff edit of it. */
export const view = Effect.fn("Promotions.view")(function* (id: PromotionId) {
  const { read } = yield* Database;
  const { products, ...promotion } = yield* asked(
    read.query.promotions.findFirst({
      where: { id },
      columns: { currency: false },
      with: { products: { columns: { id: true } } },
    }),
  );
  return { ...promotion, products: Array.map(products, Struct.get("id")) } satisfies PromotionView;
});

/** Deletes a promotion that was never used. One that was is ended by its last day. */
export const remove = Effect.fn("Promotions.remove")(function* (id: PromotionId) {
  const writer = yield* Writer;
  const { code } = yield* asked(
    first(writer.delete(promotions).where(eq(promotions.id, id)).returning({ code: promotions.code })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "promotion", name: code });
});
