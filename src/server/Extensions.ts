/** The domain extensions on sale: what staff see and change of them. */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { Array, Effect, HashMap, Option, pipe, Predicate, Record, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import {
  type DomainFees,
  type ExtensionCategoryInput,
  type ExtensionCategoryView,
  type ExtensionEdit,
  type ExtensionInput,
  type ExtensionsChange,
  type ExtensionView,
  overYears,
} from "#domain/Extensions";
import type { ExtensionCategoryId } from "#domain/Ids";
import { convert } from "#domain/Money";
import type { CurrencyCode, Extension } from "#domain/Text";

import { logged } from "./Catalog.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import { last, placeIn } from "./database/Position.ts";
import { extensionCategories, tldCategories, tldFees, tldPrices, tlds } from "./database/schema/index.ts";
import { asked, audit, first, known } from "./Operation.ts";

/** How many rows are written at once, as a statement takes only so many values. */
export const atOnce = 1000;

type Price = typeof tldPrices.$inferSelect;

export const putPrices = Effect.fn("Extensions.putPrices")(function* (
  prices: ReadonlyArray<Omit<Price, "groupId" | "id"> & { readonly groupId?: Price["groupId"] }>,
) {
  const writer = yield* Writer;
  yield* Effect.forEach(Array.chunksOf(prices, atOnce), (some) => writer.insert(tldPrices).values(some), {
    discard: true,
  });
});

/** Puts extensions into categories, also those that are in some of them already. */
export const putInto = Effect.fn("Extensions.putInto")(function* (
  extensions: ReadonlyArray<Extension>,
  categories: ReadonlyArray<ExtensionCategoryId>,
) {
  const writer = yield* Writer;
  const pairs = Array.flatMap(categories, (categoryId) => Array.map(extensions, (tld) => ({ tld, categoryId })));
  yield* Effect.forEach(
    Array.chunksOf(pairs, atOnce),
    (some) => writer.insert(tldCategories).values(some).onConflictDoNothing(),
    { discard: true },
  );
});

/** Some of the fees that everyone pays in a currency. */
export interface SomeFees {
  readonly tld: Extension;
  readonly currency: CurrencyCode;
  readonly fees: Partial<DomainFees>;
}

/** Sets some fees of extensions, each in all currencies. Their other fees stay as they are. */
export const putFees = Effect.fn("Extensions.putFees")(function* (given: ReadonlyArray<SomeFees>) {
  const writer = yield* Writer;
  const extensions = Array.dedupe(Array.map(given, Struct.get("tld")));
  const before = yield* writer
    .delete(tldFees)
    .where(and(inArray(tldFees.tld, extensions), isNull(tldFees.groupId)))
    .returning();
  const keyOf = ({ currency, tld }: Pick<SomeFees, "currency" | "tld">) => `${tld} ${currency}`;
  const kept = HashMap.fromIterable(Array.map(before, (fees) => [keyOf(fees), fees] as const));
  const rows = Array.map(given, ({ currency, fees, tld }) => ({
    ...Option.getOrElse(HashMap.get(kept, keyOf({ currency, tld })), () => ({ currency, tld })),
    ...fees,
  }));
  yield* Effect.forEach(Array.chunksOf(rows, atOnce), (some) => writer.insert(tldFees).values(some), { discard: true });
});

/** Whether the store sells domains at all. */
export const areSold = Database.use(({ read }) =>
  Effect.map(read.$count(tlds, eq(tlds.isOnSale, true)), (extensions) => extensions > 0),
);

/** An extension with everything that staff edit of it. */
export const view = Effect.fn("Extensions.view")(function* (extension: Extension) {
  const { read } = yield* Database;
  const {
    tld,
    position: _,
    rule: __,
    categories,
    fees,
    prices,
    ...columns
  } = yield* asked(
    read.query.tlds.findFirst({
      where: { tld: extension },
      with: {
        categories: { columns: { id: true } },
        prices: { orderBy: { currency: "asc", groupId: "asc", years: "asc" } },
        fees: { orderBy: { currency: "asc", groupId: "asc" } },
      },
    }),
  );
  return {
    ...columns,
    extension: tld,
    categories: Array.map(categories, Struct.get("id")),
    prices: Array.map(prices, Struct.pick(["currency", "groupId", "years", "register", "transfer", "renew"])),
    fees: Array.map(fees, Struct.omit(["id", "tld"])),
  } satisfies ExtensionView;
});

const finish = Effect.fnUntraced(function* (tld: Extension, { categories, fees, prices }: ExtensionEdit) {
  const writer = yield* Writer;
  yield* writer.delete(tldCategories).where(eq(tldCategories.tld, tld));
  yield* putInto([tld], categories);
  yield* writer.delete(tldPrices).where(eq(tldPrices.tld, tld));
  yield* putPrices(Array.map(prices, (price) => ({ ...price, tld })));
  yield* writer.delete(tldFees).where(eq(tldFees.tld, tld));
  if (fees.length > 0) yield* writer.insert(tldFees).values(Array.map(fees, (fee) => ({ ...fee, tld })));
  yield* audit({ _tag: "RecordSaved", record: "tld", name: tld });
});

export const add = Effect.fn("Extensions.add")(function* ({ extension, ...input }: ExtensionInput) {
  const writer = yield* Writer;
  const columns = Struct.omit(input, ["categories", "fees", "prices"]);
  yield* writer.insert(tlds).values({ ...columns, tld: extension, position: last(tlds.position) });
  yield* finish(extension, input);
});

export const edit = Effect.fn("Extensions.edit")(function* (extension: Extension, input: ExtensionEdit) {
  const writer = yield* Writer;
  const columns = Struct.omit(input, ["categories", "fees", "prices"]);
  yield* asked(first(writer.update(tlds).set(columns).where(eq(tlds.tld, extension)).returning({ tld: tlds.tld })));
  yield* finish(extension, input);
});

/** Deletes an extension that nobody has a domain with. One without prices is not sold any more. */
export const remove = Effect.fn("Extensions.remove")(function* (extension: Extension) {
  const writer = yield* Writer;
  yield* asked(first(writer.delete(tlds).where(eq(tlds.tld, extension)).returning({ tld: tlds.tld })));
  yield* audit({ _tag: "RecordDeleted", record: "tld", name: extension });
});

export const arrange = Effect.fn("Extensions.arrange")(function* (extensions: ReadonlyArray<Extension>) {
  const writer = yield* Writer;
  yield* writer
    .update(tlds)
    .set({ position: placeIn(extensions, tlds.tld) })
    .where(inArray(tlds.tld, [...extensions]));
  yield* audit({ _tag: "RecordsArranged", record: "tld" });
});

/** Prices differ by the years in one place, and by everything else between places. */
const placeOf = ({ currency, groupId, tld }: Price): string => `${tld} ${currency} ${groupId}`;

/** The prices in one currency for one group, for up to so many years if there is one for the first. */
const longer = (prices: ReadonlyArray<Price>, years: number) =>
  Option.match(
    Array.findFirst(prices, (price) => price.years === 1),
    {
      onNone: () => prices,
      onSome: (year) =>
        Array.map(overYears(year, years), (price) => ({
          ...Struct.pick(year, ["currency", "groupId", "tld"]),
          ...price,
        })),
    },
  );

/** Offers extensions for up to so many years, wherever they have a price for one. */
const extend = Effect.fnUntraced(function* (extensions: ReadonlyArray<Extension>, years: number) {
  const writer = yield* Writer;
  const before = yield* writer
    .delete(tldPrices)
    .where(inArray(tldPrices.tld, [...extensions]))
    .returning();
  yield* putPrices(
    pipe(
      before,
      Array.groupBy(placeOf),
      Record.values,
      Array.flatMap((prices) => longer(prices, years)),
    ),
  );
});

/** Sets what the extras of extensions cost, in every currency. */
const priceExtras = Effect.fnUntraced(function* (
  extensions: ReadonlyArray<Extension>,
  extras: NonNullable<ExtensionsChange["extras"]>,
) {
  const currencies = yield* Currencies.list;
  const own = yield* Currencies.standard;
  yield* putFees(
    Array.flatMap(extensions, (tld) =>
      Array.map(currencies, (currency) => ({
        tld,
        currency: currency.code,
        fees: Record.map(extras, (price) => (Predicate.isNullish(price) ? null : convert(price, own, currency))),
      })),
    ),
  );
});

/** Changes the same of several extensions. */
export const change = Effect.fn("Extensions.change")(function* ({
  extensions,
  extras,
  categories: into,
  years,
  ...columns
}: ExtensionsChange) {
  const writer = yield* Writer;
  const chosen = inArray(tlds.tld, [...extensions]);
  const found = yield* writer.select({ tld: tlds.tld }).from(tlds).where(chosen).for("update");
  if (found.length < extensions.length) return yield* new NotFound();
  if (Struct.keys(columns).length > 0) yield* writer.update(tlds).set(columns).where(chosen);
  if (into !== undefined) {
    yield* writer.delete(tldCategories).where(inArray(tldCategories.tld, [...extensions]));
    yield* putInto(extensions, into);
  }
  if (years !== undefined) yield* extend(extensions, years);
  if (extras !== undefined) yield* priceExtras(extensions, extras);
  return yield* audit({ _tag: "ExtensionsChanged", extensions: extensions.length });
});

export const categories = Database.use(({ read }) =>
  read.query.extensionCategories.findMany({
    columns: { id: true, name: true },
    with: { extensions: { columns: { tld: true }, orderBy: { position: "asc", tld: "asc" } } },
    orderBy: { position: "asc", id: "asc" },
  }),
).pipe(
  Effect.map(
    Array.map(({ extensions, id, name }): ExtensionCategoryView => ({
      id,
      name,
      extensions: Array.map(extensions, Struct.get("tld")),
    })),
  ),
  Effect.withSpan("Extensions.categories"),
);

/** Leaves these extensions in a category, and no others. */
const fill = Effect.fnUntraced(function* (categoryId: ExtensionCategoryId, extensions: ReadonlyArray<Extension>) {
  const writer = yield* Writer;
  const found = yield* writer
    .select({ tld: tlds.tld })
    .from(tlds)
    .where(inArray(tlds.tld, [...extensions]));
  if (found.length < extensions.length) return yield* new NotFound();
  yield* writer.delete(tldCategories).where(eq(tldCategories.categoryId, categoryId));
  return yield* putInto(extensions, [categoryId]);
});

export const addCategory = Effect.fn("Extensions.addCategory")(function* ({
  extensions,
  name,
}: ExtensionCategoryInput) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(extensionCategories)
        .values({ name, position: last(extensionCategories.position) })
        .returning({ id: extensionCategories.id }),
    ),
  );
  yield* fill(id, extensions);
  yield* logged("RecordSaved", "extensionCategory", name);
  return id;
});

export const arrangeCategories = Effect.fn("Extensions.arrangeCategories")(function* (
  ids: ReadonlyArray<ExtensionCategoryId>,
) {
  const writer = yield* Writer;
  yield* writer
    .update(extensionCategories)
    .set({ position: placeIn(ids, extensionCategories.id) })
    .where(inArray(extensionCategories.id, [...ids]));
  yield* audit({ _tag: "RecordsArranged", record: "extensionCategory" });
});

export const editCategory = Effect.fn("Extensions.editCategory")(function* (
  id: ExtensionCategoryId,
  { extensions, name }: ExtensionCategoryInput,
) {
  const writer = yield* Writer;
  yield* asked(
    first(
      writer
        .update(extensionCategories)
        .set({ name })
        .where(eq(extensionCategories.id, id))
        .returning({ id: extensionCategories.id }),
    ),
  );
  yield* fill(id, extensions);
  yield* logged("RecordSaved", "extensionCategory", name);
});

/** Deletes a category. Its extensions stay on sale. */
export const removeCategory = Effect.fn("Extensions.removeCategory")(function* (id: ExtensionCategoryId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(
      writer
        .delete(extensionCategories)
        .where(eq(extensionCategories.id, id))
        .returning({ name: extensionCategories.name }),
    ),
  );
  yield* logged("RecordDeleted", "extensionCategory", name);
});
