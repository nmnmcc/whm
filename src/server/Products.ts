/** The products on sale: what staff see and change of them. */
import { and, asc, eq, inArray, like } from "drizzle-orm";
import { Array, Effect, HashSet, pipe, Predicate, Schema, String, Struct } from "effect";

import type { ProductId } from "#domain/Ids";
import { PanelName, PanelPlan } from "#domain/Modules";
import type { Prices } from "#domain/Prices";
import { Payment, type ProductInput, type ProductView } from "#domain/Products";
import { Slug } from "#domain/Text";
import { LiveServiceStatus } from "#domain/Vocabulary";

import { last, logged, placeIn, savePrices, shownPrice } from "./Catalog.ts";
import { Database, Writer } from "./database/Database.ts";
import { addonProducts, optionGroupProducts, products, productUpgrades, services } from "./database/schema/index.ts";
import { asked, audit, first, known } from "./Operation.ts";
import { ownTemplate } from "./Templates.ts";

/** All products in the order of the store, those that are not sold any more too. */
export const list = Database.use(({ read }) =>
  read
    .select({
      id: products.id,
      groupId: products.groupId,
      name: products.name,
      slug: products.slug,
      kind: products.kind,
      module: products.module,
      payType: products.payType,
      stock: products.stock,
      hidden: products.hidden,
      retired: products.retired,
      services: read.$count(
        services,
        and(eq(services.productId, products.id), inArray(services.status, LiveServiceStatus.literals)),
      ),
    })
    .from(products)
    .orderBy(asc(products.position), asc(products.id)),
).pipe(Effect.withSpan("Products.list"));

const Plan = Schema.toCodecJson(PanelPlan);
const StoredPlan = Schema.Struct({ name: PanelName, settings: Schema.Json });

const planColumns = Effect.fnUntraced(function* (plan: PanelPlan | null) {
  if (Predicate.isNull(plan)) return { module: null, moduleSettings: {} };
  const { name, settings } = yield* Schema.encodeEffect(Plan)(plan).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(StoredPlan)),
    Effect.orDie,
  );
  return { module: name, moduleSettings: settings };
});

const planOf = ({ module: name, moduleSettings: settings }: typeof products.$inferSelect) =>
  Predicate.isNull(name) ? Effect.succeed(null) : Effect.orDie(Schema.decodeEffect(Plan)({ name, settings }));

const paymentColumns = Payment.match({
  Free: () => ({ payType: "free", billingDay: null, chargeNextDays: 0 }) as const,
  Onetime: () => ({ payType: "onetime", billingDay: null, chargeNextDays: 0 }) as const,
  Recurring: ({ billingDay, chargeNextDays }) => ({ payType: "recurring", billingDay, chargeNextDays }) as const,
});

const pricesIn = Payment.match({
  Free: (): Prices => [],
  Onetime: ({ prices }): Prices => prices,
  Recurring: ({ prices }): Prices => prices,
});

const columnsOf = Effect.fnUntraced(function* (input: ProductInput) {
  const { addons: _addons, optionGroups: _options, upgrades: _upgrades, payment, plan, ...columns } = input;
  const { welcomeTemplateId } = columns;
  if (welcomeTemplateId !== null) yield* ownTemplate(welcomeTemplateId, "Service");
  return { ...columns, ...paymentColumns(payment), ...(yield* planColumns(plan)) };
});

/** Connects a product with what can be had with it, and with what it can be changed to. */
const connect = Effect.fnUntraced(function* (productId: ProductId, input: ProductInput) {
  const writer = yield* Writer;
  yield* writer.delete(productUpgrades).where(eq(productUpgrades.productId, productId));
  yield* writer.delete(addonProducts).where(eq(addonProducts.productId, productId));
  yield* writer.delete(optionGroupProducts).where(eq(optionGroupProducts.productId, productId));
  const upgrades = Array.filter(input.upgrades, (id) => id !== productId);
  if (upgrades.length > 0) {
    yield* writer.insert(productUpgrades).values(Array.map(upgrades, (upgradeId) => ({ productId, upgradeId })));
  }
  if (input.addons.length > 0) {
    yield* writer.insert(addonProducts).values(Array.map(input.addons, (addonId) => ({ productId, addonId })));
  }
  if (input.optionGroups.length > 0) {
    yield* writer
      .insert(optionGroupProducts)
      .values(Array.map(input.optionGroups, (groupId) => ({ productId, groupId })));
  }
});

const finish = Effect.fnUntraced(function* (productId: ProductId, input: ProductInput) {
  yield* connect(productId, input);
  yield* savePrices([{ owner: { productId }, prices: pricesIn(input.payment) }]);
  yield* logged("RecordSaved", "product", input.name);
});

export const add = Effect.fn("Products.add")(function* (input: ProductInput) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(products)
        .values({ ...(yield* columnsOf(input)), position: last(products.position) })
        .returning({ id: products.id }),
    ),
  );
  yield* finish(id, input);
  return id;
});

export const edit = Effect.fn("Products.edit")(function* (id: ProductId, input: ProductInput) {
  const writer = yield* Writer;
  yield* asked(
    first(
      writer
        .update(products)
        .set(yield* columnsOf(input))
        .where(eq(products.id, id))
        .returning({ id: products.id }),
    ),
  );
  yield* finish(id, input);
});

/** A product with everything that staff edit of it. */
export const view = Effect.fn("Products.view")(function* (id: ProductId) {
  const { read } = yield* Database;
  const product = yield* asked(
    read.query.products.findFirst({
      where: { id },
      with: {
        prices: { orderBy: { currency: "asc", cycle: "asc" } },
        upgrades: { columns: { id: true } },
        addons: { columns: { id: true } },
        optionGroups: { columns: { id: true } },
      },
    }),
  );
  const prices = Array.map(product.prices, shownPrice);
  const { billingDay, chargeNextDays } = product;
  const payments = {
    free: { _tag: "Free" },
    onetime: { _tag: "Onetime", prices },
    recurring: { _tag: "Recurring", prices, billingDay, chargeNextDays },
  } as const;
  return {
    ...Struct.pick(product, [
      "id",
      "groupId",
      "name",
      "slug",
      "description",
      "searchTexts",
      "kind",
      "serverGroup",
      "setup",
      "requireDomain",
      "stock",
      "taxable",
      "hidden",
      "retired",
      "welcomeTemplateId",
    ]),
    plan: yield* planOf(product),
    payment: yield* Effect.orDie(Schema.decodeUnknownEffect(Payment)(payments[product.payType])),
    upgrades: Array.map(product.upgrades, Struct.get("id")),
    addons: Array.map(product.addons, Struct.get("id")),
    optionGroups: Array.map(product.optionGroups, Struct.get("id")),
  } satisfies ProductView;
});

/** An address that no product has: the one wanted, or else that with the first number that none has. */
export const freeSlug = Effect.fn("Products.freeSlug")(function* (wanted: Slug) {
  const { read } = yield* Database;
  if ((yield* read.query.products.findFirst({ where: { slug: wanted }, columns: { id: true } })) === undefined) {
    return wanted;
  }
  const stem = pipe(wanted, String.slice(0, 80), String.replace(/-+$/, ""));
  const found = yield* read
    .select({ slug: products.slug })
    .from(products)
    .where(like(products.slug, `${stem}-%`));
  const taken = HashSet.fromIterable(Array.map(found, Struct.get("slug")));
  const candidates = Array.map(Array.range(2, found.length + 2), (number) => Slug.make(`${stem}-${number}`));
  return yield* Effect.fromOption(Array.findFirst(candidates, (slug) => !HashSet.has(taken, slug))).pipe(Effect.orDie);
});

/** Makes a copy of a product, which nobody sees in the store until staff have changed what shall differ. */
export const duplicate = Effect.fn("Products.duplicate")(function* (id: ProductId) {
  const { id: _, ...original } = yield* view(id);
  return yield* add({ ...original, slug: yield* freeSlug(original.slug), hidden: true });
});

/** Deletes a product that nobody has ever ordered. */
export const remove = Effect.fn("Products.remove")(function* (id: ProductId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(products).where(eq(products.id, id)).returning({ name: products.name })),
  );
  yield* logged("RecordDeleted", "product", name);
});

export const arrange = Effect.fn("Products.arrange")(function* (ids: ReadonlyArray<ProductId>) {
  const writer = yield* Writer;
  yield* writer
    .update(products)
    .set({ position: placeIn(ids, products.id) })
    .where(inArray(products.id, [...ids]));
  yield* audit({ _tag: "RecordsArranged", record: "product" });
});
