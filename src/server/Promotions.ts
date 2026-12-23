/** Discounts for a code: what staff see and change of them. `Pricing.ts` says when one can be used. */
import { and, desc, eq, inArray, lt, type SQL, sql } from "drizzle-orm";
import { Array, Effect, Struct } from "effect";

import type { PromotionId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import {
  type PromotionBatch,
  PromotionCode,
  type PromotionFilter,
  type PromotionInput,
  type PromotionState,
  type PromotionView,
} from "#domain/Promotions";
import { OrderStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import { orders, promotionGroups, promotionProducts, promotions } from "./database/schema/index.ts";
import { matching, searchable } from "./database/Search.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";

/** The orders that count as a use of a promotion: those that were not withdrawn. */
export const standing = inArray(orders.status, OrderStatus.pick(["pending", "active"]).literals);

/** The promotions that match, the newest first. */
export const list = Effect.fn("Promotions.list")(function* ({ before, search, state }: PromotionFilter) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const uses = read.$count(orders, and(standing, eq(orders.promotionId, promotions.id)));
  const states: Readonly<Record<PromotionState, SQL>> = {
    ended: sql`(coalesce(${promotions.endsOn} < ${today}, false) or coalesce(${uses} >= ${promotions.maxUses}, false))`,
    planned: sql`coalesce(${promotions.startsOn} > ${today}, false)`,
    running: sql`(coalesce(${promotions.startsOn} <= ${today}, true) and coalesce(${promotions.endsOn} >= ${today}, true)
      and coalesce(${uses} < ${promotions.maxUses}, true))`,
  };
  const found = yield* read
    .select({
      id: promotions.id,
      code: promotions.code,
      discount: promotions.discount,
      startsOn: promotions.startsOn,
      endsOn: promotions.endsOn,
      uses,
      maxUses: promotions.maxUses,
    })
    .from(promotions)
    .where(
      and(
        before === undefined ? undefined : lt(promotions.id, before),
        matching(search, searchable.promotion(promotions)),
        state === undefined ? undefined : states[state],
      ),
    )
    .orderBy(desc(promotions.id))
    .limit(size + 1);
  return pageOf(found);
});

type Restrictions = Pick<PromotionInput, "groups" | "products">;
type Ids = Array.NonEmptyReadonlyArray<PromotionId>;

/** Says for which products and groups of customers some promotions are. */
const restrict = Effect.fnUntraced(function* (ids: Ids, { groups, products }: Restrictions) {
  const writer = yield* Writer;
  yield* writer.delete(promotionProducts).where(inArray(promotionProducts.promotionId, ids));
  yield* writer.delete(promotionGroups).where(inArray(promotionGroups.promotionId, ids));
  // A statement takes only so many values.
  yield* Effect.forEach(Array.chunksOf(ids, 100), (some) =>
    Effect.gen(function* () {
      const ofProducts = Array.flatMap(some, (promotionId) =>
        Array.map(products, (productId) => ({ promotionId, productId })),
      );
      const ofGroups = Array.flatMap(some, (promotionId) => Array.map(groups, (groupId) => ({ promotionId, groupId })));
      if (ofProducts.length > 0) yield* writer.insert(promotionProducts).values(ofProducts);
      if (ofGroups.length > 0) yield* writer.insert(promotionGroups).values(ofGroups);
    }),
  );
});

/** Keeps a promotion under each of some codes. */
const insert = Effect.fnUntraced(function* (
  codes: Array.NonEmptyReadonlyArray<PromotionCode>,
  { groups, products, ...input }: Omit<PromotionInput, "code">,
) {
  const writer = yield* Writer;
  const added = yield* writer
    .insert(promotions)
    .values(Array.map(codes, (code) => ({ ...input, code })))
    .returning({ id: promotions.id });
  const ids = Array.map(added, Struct.get("id"));
  if (Array.isReadonlyArrayNonEmpty(ids)) yield* restrict(ids, { groups, products });
  return ids;
});

export const add = Effect.fn("Promotions.add")(function* ({ code, ...input }: PromotionInput) {
  const [id] = yield* insert([code], input);
  yield* audit({ _tag: "RecordSaved", record: "promotion", name: code });
  return yield* known(Effect.succeed(id));
});

/** A code that nobody can guess, of signs that nobody takes for others. */
export const secretCode = Effect.map(Tokens.text(10, "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"), (text) =>
  PromotionCode.make(text),
);

/** Adds many promotions that are alike, each with a code of its own for one order. */
export const addAll = Effect.fn("Promotions.addAll")(function* ({ count, prefix, promotion }: PromotionBatch) {
  const codes = yield* Effect.forEach(Array.range(1, count), () =>
    Effect.map(secretCode, (code) => PromotionCode.make(`${prefix}-${code}`)),
  );
  yield* insert(codes, { ...promotion, maxUses: 1 });
  yield* audit({ _tag: "PromotionCodesMade", prefix, count });
  return codes;
});

export const edit = Effect.fn("Promotions.edit")(function* (id: PromotionId, input: PromotionInput) {
  const writer = yield* Writer;
  yield* asked(
    first(
      writer
        .update(promotions)
        .set(Struct.omit(input, ["groups", "products"]))
        .where(eq(promotions.id, id))
        .returning({ id: promotions.id }),
    ),
  );
  yield* restrict([id], input);
  yield* audit({ _tag: "RecordSaved", record: "promotion", name: input.code });
});

/** A promotion with everything that staff edit of it. */
export const view = Effect.fn("Promotions.view")(function* (id: PromotionId) {
  const { read } = yield* Database;
  const { groups, products, ...promotion } = yield* asked(
    read.query.promotions.findFirst({
      where: { id },
      columns: { currency: false },
      with: { groups: { columns: { id: true } }, products: { columns: { id: true } } },
    }),
  );
  return {
    ...promotion,
    groups: Array.map(groups, Struct.get("id")),
    products: Array.map(products, Struct.get("id")),
  } satisfies PromotionView;
});

/** Deletes a promotion that was never used. One that was is ended by its last day. */
export const remove = Effect.fn("Promotions.remove")(function* (id: PromotionId) {
  const writer = yield* Writer;
  const { code } = yield* asked(
    first(writer.delete(promotions).where(eq(promotions.id, id)).returning({ code: promotions.code })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "promotion", name: code });
});
