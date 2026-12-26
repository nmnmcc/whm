/** A product as it will stand in the store once all that waits is published. */
import { Array, Effect, Struct } from "effect";

import type { ProductId } from "#domain/Ids";
import { inUse } from "#domain/OwnWords";
import { pricesOf } from "#domain/Products";
import type { Look, ProductPreview } from "#domain/Store";

import { asked, Office } from "./Operation.ts";
import * as ProductDrafts from "./ProductDrafts.ts";
import * as Products from "./Products.ts";
import * as Store from "./Store.ts";

export const view = Effect.fn("ProductPreview.view")(function* (id: ProductId, look: Look) {
  const { settings } = yield* Office;
  const product = { ...(yield* Products.view(id)), ...(yield* ProductDrafts.view(id)).parts };
  // An add-on has no place of its own.
  const place = yield* asked(Effect.succeed(product.place ?? undefined));
  const { payType, periods } = Products.paymentColumns(product.payment);
  const entry = {
    ...Struct.pick(product, ["id", "name", "description", "quantities", "stock", "taxable", "termDays"]),
    slug: place.slug,
    payType,
    periods,
  };
  const section = yield* Store.sectionWith(
    place.groupId,
    (wanted) => ({
      ...entry,
      prices: Array.filter(pricesOf(product.payment), (price) => price.currency === wanted),
    }),
    look,
  );
  return { ...section, words: inUse(settings.ownWords[look.language]) } satisfies ProductPreview;
});
