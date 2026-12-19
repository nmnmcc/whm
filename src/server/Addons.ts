/** Extras for services: what staff see and change of them. */
import { and, eq, inArray } from "drizzle-orm";
import { Array, Effect, Struct } from "effect";

import type { AddonInput, AddonView } from "#domain/Addons";
import type { AddonId } from "#domain/Ids";
import { LiveServiceStatus } from "#domain/Vocabulary";

import { logged, savePrices, shownPrice } from "./Catalog.ts";
import { Database, Writer } from "./database/Database.ts";
import { addonProducts, addons, serviceAddons } from "./database/schema/index.ts";
import { asked, first, known } from "./Operation.ts";

export const list = Database.use(({ read }) =>
  read
    .select({
      id: addons.id,
      name: addons.name,
      retired: addons.retired,
      products: read.$count(addonProducts, eq(addonProducts.addonId, addons.id)),
      services: read.$count(
        serviceAddons,
        and(eq(serviceAddons.addonId, addons.id), inArray(serviceAddons.status, LiveServiceStatus.literals)),
      ),
    })
    .from(addons)
    .orderBy(addons.id),
).pipe(Effect.withSpan("Addons.list"));

const finish = Effect.fnUntraced(function* (addonId: AddonId, { name, products, prices }: AddonInput) {
  const writer = yield* Writer;
  yield* writer.delete(addonProducts).where(eq(addonProducts.addonId, addonId));
  if (products.length > 0) {
    yield* writer.insert(addonProducts).values(Array.map(products, (productId) => ({ addonId, productId })));
  }
  yield* savePrices([{ owner: { addonId }, prices }]);
  yield* logged("RecordSaved", "addon", name);
});

const columnsOf = (input: AddonInput) => Struct.pick(input, ["name", "description", "taxable", "retired"]);

export const add = Effect.fn("Addons.add")(function* (input: AddonInput) {
  const writer = yield* Writer;
  const { id } = yield* known(first(writer.insert(addons).values(columnsOf(input)).returning({ id: addons.id })));
  yield* finish(id, input);
  return id;
});

export const edit = Effect.fn("Addons.edit")(function* (id: AddonId, input: AddonInput) {
  const writer = yield* Writer;
  yield* asked(
    first(writer.update(addons).set(columnsOf(input)).where(eq(addons.id, id)).returning({ id: addons.id })),
  );
  yield* finish(id, input);
});

/** An add-on with everything that staff edit of it. */
export const view = Effect.fn("Addons.view")(function* (id: AddonId) {
  const { read } = yield* Database;
  const { prices, products, ...addon } = yield* asked(
    read.query.addons.findFirst({
      where: { id },
      with: { prices: { orderBy: { currency: "asc", cycle: "asc" } }, products: { columns: { id: true } } },
    }),
  );
  return {
    ...addon,
    prices: Array.map(prices, shownPrice),
    products: Array.map(products, Struct.get("id")),
  } satisfies AddonView;
});

/** Deletes an add-on that nobody has ever ordered. */
export const remove = Effect.fn("Addons.remove")(function* (id: AddonId) {
  const writer = yield* Writer;
  const { name } = yield* asked(first(writer.delete(addons).where(eq(addons.id, id)).returning({ name: addons.name })));
  yield* logged("RecordDeleted", "addon", name);
});
