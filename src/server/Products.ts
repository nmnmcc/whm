/** The products on sale: what staff see and change of them. */
import { and, asc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Array, Effect, Predicate, Record, Schema, Struct } from "effect";

import type { ProductCommissionChoice } from "#domain/Affiliates";
import * as Amount from "#domain/Amount";
import type { Cycle } from "#domain/Cycle";
import type { ProductGroupId, ProductId } from "#domain/Ids";
import { PanelName, PanelPlan } from "#domain/Modules";
import { convert } from "#domain/Money";
import type { Prices } from "#domain/Prices";
import {
  Delivery,
  Payment,
  type Place,
  type ProductInput,
  type ProductStart,
  type ProductView,
} from "#domain/Products";
import { resolve } from "#domain/Translated";
import { LiveServiceStatus } from "#domain/Vocabulary";

import { freeSlug, last, logged, placeIn, savePrices, shownPrice } from "./Catalog.ts";
import * as Currencies from "./Currencies.ts";
import * as CustomFields from "./CustomFields.ts";
import { Database, Writer } from "./database/Database.ts";
import {
  optionGroupProducts,
  productAddons,
  products,
  productTraits,
  productUpgrades,
  recommendations,
  services,
} from "./database/schema/index.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import * as ProductGroups from "./ProductGroups.ts";
import { ownTemplate } from "./Templates.ts";
import * as UsagePrices from "./UsagePrices.ts";

/** Where a product stands in the store, unless it is an add-on. */
const placeOf = ({ groupId, slug }: Pick<typeof products.$inferSelect, "groupId" | "slug">): Place | null =>
  Predicate.isNotNull(groupId) && Predicate.isNotNull(slug) ? { groupId, slug } : null;

/** All products and add-ons in their order, those that are not sold any more too. */
export const list = Database.use(({ read }) =>
  read
    .select({
      id: products.id,
      groupId: products.groupId,
      name: products.name,
      slug: products.slug,
      kind: products.kind,
      module: products.module,
      isFeature: sql<boolean>`${products.feature} is not null`,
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
).pipe(
  Effect.map(Array.map(({ groupId, slug, ...product }) => ({ ...product, place: placeOf({ groupId, slug }) }))),
  Effect.withSpan("Products.list"),
);

const Plan = Schema.toCodecJson(PanelPlan);
const StoredPlan = Schema.Struct({ name: PanelName, settings: Schema.Json });

const planColumns = Effect.fnUntraced(function* (plan: PanelPlan) {
  const { name, settings } = yield* Schema.encodeEffect(Plan)(plan).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(StoredPlan)),
    Effect.orDie,
  );
  return { module: name, moduleSettings: settings };
});

/** What each way to deliver a product sets. The others are cleared. */
const deliveryColumns = (delivery: Delivery) => {
  const none = { module: null, moduleSettings: {}, serverGroup: "", feature: null };
  return Delivery.match(delivery, {
    Staff: () => Effect.succeed(none),
    Account: ({ plan, serverGroup }) =>
      Effect.map(planColumns(plan), (columns) => ({ ...none, ...columns, serverGroup })),
    Feature: ({ feature }) => Effect.succeed({ ...none, feature }),
  });
};

const deliveryOf = Effect.fnUntraced(function* ({
  feature,
  module: name,
  moduleSettings: settings,
  serverGroup,
}: typeof products.$inferSelect) {
  if (Predicate.isNotNull(feature)) return Delivery.make({ _tag: "Feature", feature });
  if (Predicate.isNull(name)) return Delivery.make({ _tag: "Staff" });
  const plan = yield* Effect.orDie(Schema.decodeEffect(Plan)({ name, settings }));
  return Delivery.make({ _tag: "Account", plan, serverGroup });
});

/** When a product is paid, unless its payments say more about that. */
const usualTerms = { billingDay: null, chargeNextDays: 0, periods: null, renewAhead: null };

const paymentColumns = Payment.match({
  Free: () => ({ payType: "free", ...usualTerms }) as const,
  Onetime: () => ({ payType: "onetime", ...usualTerms }) as const,
  Recurring: ({ billingDay, chargeNextDays, periods, renewAhead }) =>
    ({ payType: "recurring", billingDay, chargeNextDays, periods, renewAhead }) as const,
});

const pricesIn = Payment.match({
  Free: (): Prices => [],
  Onetime: ({ prices }): Prices => prices,
  Recurring: ({ prices }): Prices => prices,
});

const columnsOf = Effect.fnUntraced(function* (input: ProductInput) {
  const {
    addons: _addons,
    optionGroups: _options,
    parents: _parents,
    upgrades: _upgrades,
    delivery,
    payment,
    place,
    ...columns
  } = input;
  const { farewellTemplateId, welcomeTemplateId } = columns;
  if (welcomeTemplateId !== null) yield* ownTemplate(welcomeTemplateId, "Service");
  if (farewellTemplateId !== null) yield* ownTemplate(farewellTemplateId, "Service");
  return {
    ...columns,
    ...(place === null ? { groupId: null, slug: null } : Struct.pick(place, ["groupId", "slug"])),
    ...paymentColumns(payment),
    ...(yield* deliveryColumns(delivery)),
  };
});

/** Connects a product with what can be had with it, and with what it can be changed to. */
const connect = Effect.fnUntraced(function* (productId: ProductId, input: ProductInput) {
  const writer = yield* Writer;
  yield* writer
    .delete(productAddons)
    .where(or(eq(productAddons.productId, productId), eq(productAddons.addonId, productId)));
  yield* writer.delete(optionGroupProducts).where(eq(optionGroupProducts.productId, productId));
  const upgrades = Array.filter(input.upgrades, (id) => id !== productId);
  if (upgrades.length > 0) {
    yield* writer.insert(productUpgrades).values(Array.map(upgrades, (upgradeId) => ({ productId, upgradeId })));
  }
  const addons = [
    ...Array.map(input.addons, (addonId) => ({ productId, addonId })),
    ...Array.map(input.parents, (parentId) => ({ productId: parentId, addonId: productId })),
  ];
  if (addons.length > 0) yield* writer.insert(productAddons).values(addons);
  if (input.optionGroups.length > 0) {
    yield* writer
      .insert(optionGroupProducts)
      .values(Array.map(input.optionGroups, (groupId) => ({ productId, groupId })));
  }
  if (input.place === null) return;
  const { groupId, traits } = input.place;
  const had = Array.map(Record.toEntries(traits), ([traitId, value]) => ({ productId, traitId, groupId, value }));
  if (had.length > 0) yield* writer.insert(productTraits).values(had);
});

/**
 * Takes a product out of what its section says of it: what it has there, and that it is recommended if it moves on.
 * What can be changed to it stays only as long as both are set up in the same way.
 */
const leave = Effect.fnUntraced(function* (productId: ProductId, { delivery, place }: ProductInput) {
  const writer = yield* Writer;
  const { feature, module } = yield* deliveryColumns(delivery);
  const others = alias(products, "others");
  const isOtherwise = or(
    sql`${others.module} is distinct from ${module}`,
    Predicate.isNull(feature) ? isNotNull(others.feature) : isNull(others.feature),
  );
  yield* writer
    .delete(productUpgrades)
    .where(
      or(
        eq(productUpgrades.productId, productId),
        and(
          eq(productUpgrades.upgradeId, productId),
          inArray(productUpgrades.productId, writer.select({ id: others.id }).from(others).where(isOtherwise)),
        ),
      ),
    );
  yield* writer.delete(productTraits).where(eq(productTraits.productId, productId));
  yield* writer
    .delete(recommendations)
    .where(
      and(
        eq(recommendations.productId, productId),
        place === null ? undefined : ne(recommendations.groupId, place.groupId),
      ),
    );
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
  if (input.kind === "server") yield* CustomFields.addServerFields(id);
  return id;
});

/** What there is to say of a product that is like most others. */
interface Plain extends Pick<ProductInput, "delivery" | "hidden" | "kind" | "name" | "requireDomain"> {
  readonly groupId: ProductGroupId;
  readonly cycle: Cycle;
  /** What it costs in the default currency. In each of the others it costs what that is worth. */
  readonly price: Amount.Amount;
}

const plainPayment = Effect.fnUntraced(function* ({ cycle, price }: Pick<Plain, "cycle" | "price">) {
  if (cycle === "free") return Payment.make({ _tag: "Free" });
  const own = yield* Currencies.standard;
  const fees = Array.map(yield* Currencies.list, (currency) => ({
    currency: currency.code,
    price: convert(price, own, currency),
    setupFee: Amount.zero,
  }));
  return cycle === "onetime"
    ? Payment.make({ _tag: "Onetime", prices: Array.map(fees, (fee) => ({ ...fee, cycle })) })
    : Payment.make({ _tag: "Recurring", prices: Array.map(fees, (fee) => ({ ...fee, cycle })), ...usualTerms });
});

/** Adds a product that is like most others. Its address in the store follows its name. */
export const addPlain = Effect.fn("Products.addPlain")(function* ({ cycle, groupId, price, ...said }: Plain) {
  const { settings } = yield* Office;
  return yield* add({
    ...said,
    place: { groupId, slug: yield* freeSlug(products, resolve(said.name, [settings.language])), traits: {} },
    description: {},
    suspendsParent: false,
    payment: yield* plainPayment({ cycle, price }),
    quantities: "one",
    setup: "payment",
    stock: null,
    taxable: true,
    retired: false,
    welcomeTemplateId: null,
    termDays: null,
    farewellTemplateId: null,
    upgrades: [],
    addons: [],
    parents: [],
    optionGroups: [],
  });
});

/** Puts a product on sale, in a group that may be new as well. */
export const start = Effect.fn("Products.start")(function* ({ cycle, group, kind, name, plan, price }: ProductStart) {
  const groupId = group._tag === "New" ? yield* ProductGroups.addNamed(group.name, false) : group.id;
  return yield* addPlain({
    groupId,
    name,
    kind,
    delivery: plan === null ? { _tag: "Staff" } : { _tag: "Account", plan, serverGroup: "" },
    // An account or a machine is reached by a name of its own.
    requireDomain: kind !== "other",
    hidden: false,
    cycle,
    price,
  });
});

export const edit = Effect.fn("Products.edit")(function* (id: ProductId, input: ProductInput) {
  const writer = yield* Writer;
  yield* leave(id, input);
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
        parents: { columns: { id: true } },
        optionGroups: { columns: { id: true } },
        traits: { columns: { traitId: true, value: true } },
      },
    }),
  );
  const place = placeOf(product);
  const traits = Record.fromIterableWith(product.traits, ({ traitId, value }) => [traitId, value]);
  const prices = Array.map(product.prices, shownPrice);
  const rules = Struct.pick(product, ["billingDay", "chargeNextDays", "periods", "renewAhead"]);
  const payments = {
    free: { _tag: "Free" },
    onetime: { _tag: "Onetime", prices },
    recurring: { _tag: "Recurring", prices, ...rules },
  } as const;
  return {
    ...Struct.pick(product, [
      "id",
      "name",
      "description",
      "searchTexts",
      "kind",
      "suspendsParent",
      "quantities",
      "setup",
      "requireDomain",
      "stock",
      "taxable",
      "hidden",
      "retired",
      "welcomeTemplateId",
      "termDays",
      "farewellTemplateId",
    ]),
    place: place === null ? null : { ...place, traits },
    delivery: yield* deliveryOf(product),
    payment: yield* Effect.orDie(Schema.decodeUnknownEffect(Payment)(payments[product.payType])),
    upgrades: Array.map(product.upgrades, Struct.get("id")),
    addons: Array.map(product.addons, Struct.get("id")),
    parents: Array.map(product.parents, Struct.get("id")),
    optionGroups: Array.map(product.optionGroups, Struct.get("id")),
  } satisfies ProductView;
});

/** Makes a copy of a product, which nobody sees in the store until staff have changed what shall differ. */
/** What affiliates earn with a product, if it is not what they earn with the others. */
export const commission = Effect.fn("Products.commission")(function* (id: ProductId) {
  const { read } = yield* Database;
  return yield* asked(read.query.products.findFirst({ where: { id }, columns: { commission: true } }));
});

/** Sets what affiliates earn with a product from now on. */
export const setCommission = Effect.fn("Products.setCommission")(function* (
  id: ProductId,
  choice: ProductCommissionChoice,
) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.update(products).set(choice).where(eq(products.id, id)).returning({ name: products.name })),
  );
  yield* logged("RecordSaved", "product", name);
});

export const duplicate = Effect.fn("Products.duplicate")(function* (id: ProductId) {
  const { id: _, place, ...original } = yield* view(id);
  const copy = yield* add({
    ...original,
    place: Predicate.isNull(place) ? null : { ...place, slug: yield* freeSlug(products, place.slug) },
    hidden: true,
  });
  const byUse = yield* UsagePrices.view(id);
  if (Array.isReadonlyArrayNonEmpty(byUse)) yield* UsagePrices.save(copy, byUse);
  const earned = yield* commission(id);
  if (Predicate.isNotNull(earned.commission)) yield* setCommission(copy, earned);
  return copy;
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
