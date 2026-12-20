/** The sections of the store. */
import { asc, eq, inArray } from "drizzle-orm";
import { Effect } from "effect";

import type { ProductGroupId } from "#domain/Ids";
import type { ProductGroupInput } from "#domain/ProductGroups";

import { last, logged, placeIn } from "./Catalog.ts";
import { Database, Writer } from "./database/Database.ts";
import { productGroups, products } from "./database/schema/index.ts";
import { asked, audit, first, known } from "./Operation.ts";

/** All groups in the order of the store. */
export const list = Database.use(({ read }) =>
  read
    .select({
      id: productGroups.id,
      name: productGroups.name,
      slug: productGroups.slug,
      headline: productGroups.headline,
      searchTexts: productGroups.searchTexts,
      hidden: productGroups.hidden,
      products: read.$count(products, eq(products.groupId, productGroups.id)),
    })
    .from(productGroups)
    .orderBy(asc(productGroups.position), asc(productGroups.id)),
).pipe(Effect.withSpan("ProductGroups.list"));

export const add = Effect.fn("ProductGroups.add")(function* (input: ProductGroupInput) {
  const writer = yield* Writer;
  const { id } = yield* known(
    first(
      writer
        .insert(productGroups)
        .values({ ...input, position: last(productGroups.position) })
        .returning({ id: productGroups.id }),
    ),
  );
  yield* logged("RecordSaved", "productGroup", input.name);
  return id;
});

export const edit = Effect.fn("ProductGroups.edit")(function* (id: ProductGroupId, input: ProductGroupInput) {
  const writer = yield* Writer;
  yield* asked(
    first(writer.update(productGroups).set(input).where(eq(productGroups.id, id)).returning({ id: productGroups.id })),
  );
  yield* logged("RecordSaved", "productGroup", input.name);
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
