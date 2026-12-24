/**
 * What staff want to change of products and have not published. All of them share it. Until somebody publishes it, it
 * changes nothing: the log says nothing of it, and the draft itself who wanted what.
 */
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { Array, type DateTime, Effect, Equal, Order, pipe, Record, Schema, Struct } from "effect";

import type { AdminId, ProductId } from "#domain/Ids";
import type { Prices } from "#domain/Prices";
import { Payment, ProductChange, type ProductDraft, ProductPart, type ProductView } from "#domain/Products";

import { actingAdmin } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import { productDrafts } from "./database/schema/index.ts";
import { asked, Office } from "./Operation.ts";

// What a product says to its panel is kept in the open, as no plugin may ask for a secret there.
const Kept = Schema.toCodecJson(ProductChange);
const encode = Schema.encodeEffect(Kept);
const decode = Schema.decodeUnknownEffect(Kept);

/** Parts of a product as they are kept, each by its name. */
export type Written = Readonly<Partial<Record<ProductPart, Schema.Json>>>;

const bySlot = Order.mapInput(Order.String, ({ currency, cycle }: Prices[number]) => `${currency} ${cycle}`);
const inOrder = <A extends Prices[number]>(prices: ReadonlyArray<A>) => Array.sort(prices, bySlot);
const sorted = <A extends string>(ids: ReadonlyArray<A>) => Array.sort(ids, Order.String);
const byId = Order.mapInput(Order.String, ({ id }: { readonly id: ProductId }) => id);

/** What says the same is the same: neither prices nor what goes with a product have an order that means anything. */
const settled = ({ addons, optionGroups, parents, payment, upgrades, ...parts }: ProductChange): ProductChange => ({
  ...parts,
  ...(addons === undefined ? {} : { addons: Array.sort(addons, byId) }),
  ...(optionGroups === undefined ? {} : { optionGroups: sorted(optionGroups) }),
  ...(parents === undefined ? {} : { parents: Array.sort(parents, byId) }),
  ...(upgrades === undefined ? {} : { upgrades: Array.sort(upgrades, byId) }),
  ...(payment === undefined
    ? {}
    : {
        payment: Payment.match(payment, {
          Free: (free): Payment => free,
          Onetime: (onetime): Payment => ({ ...onetime, prices: inOrder(onetime.prices) }),
          Recurring: (recurring): Payment => ({ ...recurring, prices: inOrder(recurring.prices) }),
        }),
      }),
});

/** Parts of a product, or all of them, as they are kept. */
export const written = (parts: ProductChange): Effect.Effect<Written> =>
  encode(settled(Struct.pick(parts, ProductPart.literals))).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.JsonObject)),
    Effect.orDie,
  );

export const differing = (some: Written, others: Written): ReadonlyArray<ProductPart> =>
  Array.filter(ProductPart.literals, (part) => !Equal.equals(some[part], others[part]));

const drop = Effect.fnUntraced(function* (productId: ProductId, parts: ReadonlyArray<ProductPart>) {
  const writer = yield* Writer;
  yield* writer
    .delete(productDrafts)
    .where(and(eq(productDrafts.productId, productId), inArray(productDrafts.part, [...parts])));
});

/** Has parts of a product wait. One that is to be as it is already leaves the draft. */
export const put = Effect.fn("ProductDrafts.put")(function* (product: ProductView, change: ProductChange) {
  const writer = yield* Writer;
  const { now: changedAt } = yield* Office;
  const adminId = yield* actingAdmin;
  const current = yield* written(product);
  const wanted = yield* written(change);
  const others = Array.filter(differing(wanted, current), (part) => wanted[part] !== undefined);
  yield* drop(product.id, Array.difference(ProductPart.literals, differing(wanted, current)));
  if (Array.isReadonlyArrayEmpty(others)) return;
  yield* writer
    .insert(productDrafts)
    .values(Array.map(others, (part) => ({ productId: product.id, part, value: wanted[part], adminId, changedAt })))
    .onConflictDoUpdate({
      target: [productDrafts.productId, productDrafts.part],
      // Whoever wanted it published at a time had not seen this.
      set: { value: sql`excluded.value`, adminId, changedAt, publishAt: null, publisherId: null },
      // Who saves the same again has changed nothing.
      setWhere: sql`${productDrafts.value} is distinct from excluded.value`,
    });
});

/** Takes one part out of the draft, or all. */
export const undo = Effect.fn("ProductDrafts.undo")(function* (id: ProductId, part: ProductPart | null) {
  yield* drop(id, part === null ? ProductPart.literals : [part]);
});

/** Has parts that wait be published by themselves at a time, or without a time only by somebody. */
export const schedule = Effect.fn("ProductDrafts.schedule")(function* (
  id: ProductId,
  parts: ReadonlyArray<ProductPart>,
  publishAt: DateTime.Utc | null,
) {
  const writer = yield* Writer;
  yield* writer
    .update(productDrafts)
    .set({ publishAt, publisherId: publishAt === null ? null : yield* actingAdmin })
    .where(and(eq(productDrafts.productId, id), inArray(productDrafts.part, [...parts])));
});

/** What of some product is to be published together. */
interface Due {
  readonly productId: ProductId;
  readonly parts: ReadonlyArray<ProductPart>;
  readonly dueAt: DateTime.Utc;
  readonly adminId: AdminId | null;
}

/** Takes the parts whose time has come. They go on waiting, but not for a time any more. */
export const takeDue = Effect.gen(function* () {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const rows = yield* writer
    .select(Struct.pick(productDrafts, ["part", "productId", "publisherId"]))
    .from(productDrafts)
    .where(lte(productDrafts.publishAt, now))
    .orderBy(asc(productDrafts.productId), asc(productDrafts.part))
    .for("update");
  const due = pipe(
    rows,
    Array.groupBy(({ productId, publisherId }): string => `${productId} ${publisherId}`),
    Record.values,
    Array.map(([first, ...others]): Due => ({
      productId: first.productId,
      parts: Array.map([first, ...others], Struct.get("part")),
      dueAt: now,
      adminId: first.publisherId,
    })),
  );
  yield* Effect.forEach(due, ({ parts, productId }) => schedule(productId, parts, null), { discard: true });
  return due;
}).pipe(Effect.withSpan("ProductDrafts.takeDue"));

/** What waits of a product, and who wanted it. */
export const view = Effect.fn("ProductDrafts.view")(function* (id: ProductId) {
  const { read } = yield* Database;
  yield* asked(read.query.products.findFirst({ where: { id }, columns: { id: true } }));
  const rows = yield* read.query.productDrafts.findMany({
    where: { productId: id },
    with: { admin: { columns: { name: true } } },
    orderBy: { changedAt: "desc", part: "asc" },
  });
  return {
    parts: yield* Effect.orDie(decode(Record.fromEntries(Array.map(rows, ({ part, value }) => [part, value])))),
    changes: Array.map(rows, ({ admin, changedAt, part, publishAt }) => ({
      part,
      changedAt,
      publishAt,
      admin: admin?.name ?? null,
    })),
  } satisfies ProductDraft;
});

/** What is now as it was to be does not wait any more. */
export const settle = Effect.fn("ProductDrafts.settle")(function* (id: ProductId, now: Written) {
  const writer = yield* Writer;
  const rows = yield* writer
    .select({ part: productDrafts.part, value: productDrafts.value })
    .from(productDrafts)
    .where(eq(productDrafts.productId, id));
  yield* drop(
    id,
    pipe(
      rows,
      Array.filter(({ part, value }) => Equal.equals(value, now[part])),
      Array.map(Struct.get("part")),
    ),
  );
});

/** Has the prices that wait follow those of the product. They stay what somebody wanted, and for the same time. */
export const follow = Effect.fn("ProductDrafts.follow")(function* (product: ProductView, payment: Payment) {
  const writer = yield* Writer;
  const { payment: value } = yield* written({ payment });
  yield* writer
    .update(productDrafts)
    .set({ value })
    .where(and(eq(productDrafts.productId, product.id), eq(productDrafts.part, "payment")));
  yield* settle(product.id, yield* written(product));
});
