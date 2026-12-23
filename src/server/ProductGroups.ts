/** The sections of the store. */
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { Array, Effect, Predicate, Struct } from "effect";

import type { ProductGroupId } from "#domain/Ids";
import type { ProductGroupInput } from "#domain/ProductGroups";
import { resolve } from "#domain/Translated";

import { freeSlug, last, logged, placeIn } from "./Catalog.ts";
import { Database, Writer } from "./database/Database.ts";
import { productGroups, products, recommendations, traits } from "./database/schema/index.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";

/** All groups in the order of the store. */
export const list = Database.use(({ read }) =>
  read.query.productGroups.findMany({
    columns: { position: false },
    extras: { products: ({ id }) => read.$count(products, eq(products.groupId, id)) },
    with: {
      traits: { columns: { id: true, name: true }, orderBy: { position: "asc" } },
      recommendation: { columns: { productId: true, text: true } },
    },
    orderBy: { position: "asc", id: "asc" },
  }),
).pipe(Effect.withSpan("ProductGroups.list"));

/**
 * Saves what the products of a group are compared by. One that exists is only changed if it is in this group, and what
 * products have of one that goes is deleted with it.
 */
const saveTraits = Effect.fnUntraced(function* (groupId: ProductGroupId, given: ProductGroupInput["traits"]) {
  const writer = yield* Writer;
  const ids = Array.filter(Array.map(given, Struct.get("id")), Predicate.isNotNull);
  yield* writer.delete(traits).where(and(eq(traits.groupId, groupId), notInArray(traits.id, ids)));
  yield* Effect.forEach(
    given,
    ({ id, name }, position) =>
      Predicate.isNull(id)
        ? writer.insert(traits).values({ groupId, name, position })
        : asked(
            first(
              writer
                .update(traits)
                .set({ name, position })
                .where(and(eq(traits.id, id), eq(traits.groupId, groupId)))
                .returning({ id: traits.id }),
            ),
          ),
    { discard: true },
  );
});

const finish = Effect.fnUntraced(function* (groupId: ProductGroupId, input: ProductGroupInput) {
  const writer = yield* Writer;
  yield* saveTraits(groupId, input.traits);
  yield* writer.delete(recommendations).where(eq(recommendations.groupId, groupId));
  if (input.recommendation !== null) {
    yield* writer.insert(recommendations).values({ ...input.recommendation, groupId });
  }
  yield* logged("RecordSaved", "productGroup", input.name);
});

export const add = Effect.fn("ProductGroups.add")(function* (input: ProductGroupInput) {
  const writer = yield* Writer;
  const { recommendation: _recommendation, traits: _traits, ...columns } = input;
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

/** Adds a group of which there is nothing to say yet but its name. */
export const addNamed = Effect.fn("ProductGroups.addNamed")(function* (
  name: ProductGroupInput["name"],
  hidden: boolean,
) {
  const { settings } = yield* Office;
  return yield* add({
    name,
    slug: yield* freeSlug(productGroups, resolve(name, [settings.language])),
    headline: {},
    hidden,
    traits: [],
    recommendation: null,
  });
});

export const edit = Effect.fn("ProductGroups.edit")(function* (id: ProductGroupId, input: ProductGroupInput) {
  const writer = yield* Writer;
  const { recommendation: _recommendation, traits: _traits, ...columns } = input;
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
