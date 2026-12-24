/** The sections of the store. */
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { Array, Effect, Predicate, Record, Struct } from "effect";

import type { ProductGroupId } from "#domain/Ids";
import type { Measure } from "#domain/Packages";
import type { ProductGroupInput, ProductGroupView, TraitInput } from "#domain/ProductGroups";
import { resolve } from "#domain/Translated";

import { freeSlug, logged } from "./Catalog.ts";
import { Database, Writer } from "./database/Database.ts";
import { last, placeIn } from "./database/Position.ts";
import { productGroups, products, productTraits, traits } from "./database/schema/index.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import * as PanelPackages from "./PanelPackages.ts";
import * as Traits from "./Traits.ts";

/** All groups in the order of the store. */
export const list = Database.use(({ read }) =>
  read.query.productGroups.findMany({
    columns: { id: true, name: true, slug: true, hidden: true },
    extras: { products: ({ id }) => read.$count(products, eq(products.groupId, id)) },
    orderBy: { position: "asc", id: "asc" },
  }),
).pipe(Effect.withSpan("ProductGroups.list"));

/** A group with what its products are compared by. */
export const view = Effect.fn("ProductGroups.view")(function* (id: ProductGroupId) {
  const { read } = yield* Database;
  const { traits: compared, ...group } = yield* asked(
    read.query.productGroups.findFirst({
      where: { id },
      columns: { position: false },
      with: {
        traits: {
          columns: { id: true, name: true, measure: true },
          with: { values: { columns: { productId: true, value: true } } },
          orderBy: { position: "asc" },
        },
      },
    }),
  );
  return {
    ...group,
    traits: Array.map(compared, ({ values, ...trait }) => ({
      ...trait,
      values: Record.fromIterableWith(values, ({ productId, value }) => [productId, value]),
    })),
    packages: yield* PanelPackages.inGroups([id]),
  } satisfies ProductGroupView;
});

/** Saves one of the things that the products of a group are compared by. One that exists has to be in this group. */
const saveTrait = Effect.fnUntraced(function* (
  groupId: ProductGroupId,
  { id, measure, name, values }: TraitInput,
  position: number,
) {
  const writer = yield* Writer;
  const { id: traitId } = yield* asked(
    first(
      id === null
        ? writer.insert(traits).values({ groupId, measure, name, position }).returning({ id: traits.id })
        : writer
            .update(traits)
            .set({ measure, name, position })
            .where(and(eq(traits.id, id), eq(traits.groupId, groupId)))
            .returning({ id: traits.id }),
    ),
  );
  yield* writer.delete(productTraits).where(eq(productTraits.traitId, traitId));
  const had = Array.map(Record.toEntries(values), ([productId, value]) => ({ productId, traitId, groupId, value }));
  if (had.length > 0) yield* writer.insert(productTraits).values(had);
});

const finish = Effect.fnUntraced(function* (groupId: ProductGroupId, { name, traits: given }: ProductGroupInput) {
  const writer = yield* Writer;
  const ids = Array.filter(Array.map(given, Struct.get("id")), Predicate.isNotNull);
  yield* writer.delete(traits).where(and(eq(traits.groupId, groupId), notInArray(traits.id, ids)));
  yield* Effect.forEach(given, (trait, position) => saveTrait(groupId, trait, position), { discard: true });
  yield* Traits.learn(groupId);
  yield* logged("RecordSaved", "productGroup", name);
});

export const add = Effect.fn("ProductGroups.add")(function* (input: ProductGroupInput) {
  const writer = yield* Writer;
  const { traits: _traits, ...columns } = input;
  const { id } = yield* known(
    first(
      writer
        .insert(productGroups)
        .values({ ...columns, position: last(productGroups.position) })
        .returning({ id: productGroups.id }),
    ),
  );
  yield* finish(id, input);
  return id;
});

/** Adds a group of which there is nothing to say yet but its name, and what the packages of its products hold. */
export const addNamed = Effect.fn("ProductGroups.addNamed")(function* (
  name: ProductGroupInput["name"],
  { hidden = false, measures = [] }: { readonly hidden?: boolean; readonly measures?: ReadonlyArray<Measure> } = {},
) {
  const { settings } = yield* Office;
  return yield* add({
    name,
    slug: yield* freeSlug(productGroups, resolve(name, [settings.language])),
    headline: {},
    hidden,
    traits: Array.map(measures, (measure) => ({ id: null, name: {}, measure, values: {} })),
  });
});

export const edit = Effect.fn("ProductGroups.edit")(function* (id: ProductGroupId, input: ProductGroupInput) {
  const writer = yield* Writer;
  const { traits: _traits, ...columns } = input;
  yield* asked(
    first(
      writer.update(productGroups).set(columns).where(eq(productGroups.id, id)).returning({ id: productGroups.id }),
    ),
  );
  yield* finish(id, input);
});

/** Deletes a group that has no products. */
export const remove = Effect.fn("ProductGroups.remove")(function* (id: ProductGroupId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(productGroups).where(eq(productGroups.id, id)).returning({ name: productGroups.name })),
  );
  yield* logged("RecordDeleted", "productGroup", name);
});

export const arrange = Effect.fn("ProductGroups.arrange")(function* (ids: ReadonlyArray<ProductGroupId>) {
  const writer = yield* Writer;
  yield* writer
    .update(productGroups)
    .set({ position: placeIn(ids, productGroups.id) })
    .where(inArray(productGroups.id, [...ids]));
  yield* audit({ _tag: "RecordsArranged", record: "productGroup" });
});
