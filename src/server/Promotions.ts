/** Discounts for a code: what staff see and change of them. `Pricing.ts` says when one can be used. */
import { and, count, desc, eq, getColumns, inArray, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { Array, Effect, Struct } from "effect";

import type { PromotionId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import {
  type PromotionBatch,
  PromotionCode,
  type PromotionCounts,
  type PromotionCountsFilter,
  type PromotionFilter,
  type PromotionInput,
  PromotionStanding,
  type PromotionState,
  type PromotionStop,
  type PromotionView,
} from "#domain/Promotions";
import { OrderStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import { orders, products, promotionGroups, promotionProducts, promotions } from "./database/schema/index.ts";
import { matching, searchable } from "./database/Search.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";

/** The orders that count as a use of a promotion: those that were not withdrawn. */
export const standing = inArray(orders.status, OrderStatus.pick(["pending", "active"]).literals);

/** How many orders have used a promotion. */
const usesOf = Effect.map(Database, ({ read }) =>
  read.$count(orders, and(standing, eq(orders.promotionId, promotions.id))),
);

/** Whether a promotion can be used today. What staff did counts before its days, and these before its uses. */
const standingOf = Effect.map(
  Effect.all({ uses: usesOf, office: Office }),
  ({ office: { today }, uses }) => sql<PromotionStanding>`case
    when ${promotions.isStopped} then 'stopped'
    when ${promotions.endsOn} < ${today} then 'over'
    when ${uses} >= ${promotions.maxUses} then 'used_up'
    when ${promotions.startsOn} > ${today} then 'planned'
    else 'running'
  end`,
);

/** The part of the list where a promotion is. */
const partOf: Readonly<Record<PromotionStanding, PromotionState>> = {
  running: "running",
  planned: "planned",
  over: "ended",
  used_up: "ended",
  stopped: "ended",
};
const standingsIn = (state: PromotionState) => Array.filter(PromotionStanding.literals, (one) => partOf[one] === state);

/** What a filter asks of promotions, whichever part of the list is shown. */
const meant = Effect.fnUntraced(function* ({ kind, product, search }: PromotionCountsFilter) {
  const { read } = yield* Database;
  const named = read
    .select({ id: promotionProducts.promotionId })
    .from(promotionProducts)
    .where(eq(promotionProducts.promotionId, promotions.id));
  return and(
    matching(search, searchable.promotion(promotions)),
    kind === undefined ? undefined : eq(sql`${promotions.discount} ->> '_tag'`, kind),
    product === undefined
      ? undefined
      : and(
          isNull(promotions.domains),
          or(
            notExists(named),
            inArray(
              promotions.id,
              read
                .select({ id: promotionProducts.promotionId })
                .from(promotionProducts)
                .where(eq(promotionProducts.productId, product)),
            ),
          ),
        ),
  );
});

/** The part of a list that a filter asks for, by the IDs of its promotions, and one more if there are more. */
export const chosen = Effect.fn("Promotions.chosen")(function* ({ before, state, ...filter }: PromotionFilter) {
  const { read } = yield* Database;
  return read
    .select({ id: promotions.id })
    .from(promotions)
    .where(
      and(
        before === undefined ? undefined : lt(promotions.id, before),
        state === undefined ? undefined : inArray(yield* standingOf, standingsIn(state)),
        yield* meant(filter),
      ),
    )
    .orderBy(desc(promotions.id))
    .limit(size + 1);
});

/** The promotions that match, the newest first. */
export const list = Effect.fn("Promotions.list")(function* (filter: PromotionFilter) {
  const { read } = yield* Database;
  const found = yield* read
    .select({
      ...Struct.pick(getColumns(promotions), [
        "code",
        "discount",
        "domains",
        "endsOn",
        "id",
        "maxUses",
        "recurring",
        "renewals",
        "startsOn",
      ]),
      uses: yield* usesOf,
      standing: yield* standingOf,
    })
    .from(promotions)
    .where(inArray(promotions.id, yield* chosen(filter)))
    .orderBy(desc(promotions.id));
  const named = yield* read
    .select({ id: promotionProducts.promotionId, name: products.name })
    .from(promotionProducts)
    .innerJoin(products, eq(products.id, promotionProducts.productId))
    .where(inArray(promotionProducts.promotionId, Array.map(found, Struct.get("id"))))
    .orderBy(products.position, products.id);
  return pageOf(
    Array.map(found, (promotion) => ({
      ...promotion,
      products: Array.flatMap(named, ({ id, name }) => (id === promotion.id ? [name] : [])),
    })),
  );
});

/** How many promotions match in each part of the list. */
export const counts = Effect.fn("Promotions.counts")(function* (filter: PromotionCountsFilter) {
  const { read } = yield* Database;
  const found = yield* (
    read
      .select({ standing: yield* standingOf, count: count() })
      .from(promotions)
      .where(yield* meant(filter))
      // The first of what is selected, as the database takes the same expression with other parameters for another one.
      .groupBy(sql`1`)
  );
  const inState = (state?: PromotionState) =>
    Array.reduce(found, 0, (sum, one) =>
      state === undefined || partOf[one.standing] === state ? sum + one.count : sum,
    );
  return {
    all: inState(),
    running: inState("running"),
    planned: inState("planned"),
    ended: inState("ended"),
  } satisfies PromotionCounts;
});

/** Ends a promotion before its last day, or lets it go on. What was ordered with it is renewed as was agreed. */
export const stop = Effect.fn("Promotions.stop")(function* (id: PromotionId, { isStopped }: PromotionStop) {
  const writer = yield* Writer;
  const { code } = yield* asked(
    first(
      writer.update(promotions).set({ isStopped }).where(eq(promotions.id, id)).returning({ code: promotions.code }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "promotion", name: code });
});

type Restrictions = Pick<PromotionInput, "groups" | "products">;
type Ids = Array.NonEmptyReadonlyArray<PromotionId>;

/** Says for which products and groups of customers some promotions are. */
const restrict = Effect.fnUntraced(function* (ids: Ids, { groups, products: named }: Restrictions) {
  const writer = yield* Writer;
  yield* writer.delete(promotionProducts).where(inArray(promotionProducts.promotionId, ids));
  yield* writer.delete(promotionGroups).where(inArray(promotionGroups.promotionId, ids));
  // A statement takes only so many values.
  yield* Effect.forEach(Array.chunksOf(ids, 100), (some) =>
    Effect.gen(function* () {
      const ofProducts = Array.flatMap(some, (promotionId) =>
        Array.map(named, (productId) => ({ promotionId, productId })),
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
  { groups, products: named, ...input }: Omit<PromotionInput, "code">,
) {
  const writer = yield* Writer;
  const added = yield* writer
    .insert(promotions)
    .values(Array.map(codes, (code) => ({ ...input, code })))
    .returning({ id: promotions.id });
  const ids = Array.map(added, Struct.get("id"));
  if (Array.isReadonlyArrayNonEmpty(ids)) yield* restrict(ids, { groups, products: named });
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
export const addAll = Effect.fn("Promotions.addAll")(function* ({ count: wanted, prefix, promotion }: PromotionBatch) {
  const codes = yield* Effect.forEach(Array.range(1, wanted), () =>
    Effect.map(secretCode, (code) => PromotionCode.make(`${prefix}-${code}`)),
  );
  yield* insert(codes, { ...promotion, maxUses: 1 });
  yield* audit({ _tag: "PromotionCodesMade", prefix, count: wanted });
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
  const {
    groups,
    isStopped: _,
    products: named,
    ...promotion
  } = yield* asked(
    read.query.promotions.findFirst({
      where: { id },
      with: { groups: { columns: { id: true } }, products: { columns: { id: true } } },
    }),
  );
  const now = yield* known(
    first(
      read
        .select({ standing: yield* standingOf, uses: yield* usesOf })
        .from(promotions)
        .where(eq(promotions.id, id)),
    ),
  );
  return {
    ...promotion,
    ...now,
    groups: Array.map(groups, Struct.get("id")),
    products: Array.map(named, Struct.get("id")),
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
