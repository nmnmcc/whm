/** The sections of the store, as staff edit them. */
import { Schema } from "effect";

import { ProductGroupId } from "./Ids.ts";
import { Slug } from "./Text.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";

export const ProductGroupInput = Schema.Struct({
  name: TranslatedLine,
  slug: Slug,
  headline: TranslatedNotes,
  /** Whether only those find it who know its address. */
  hidden: Schema.Boolean,
});
export type ProductGroupInput = typeof ProductGroupInput.Type;

export const ProductGroupView = Schema.Struct({
  ...ProductGroupInput.fields,
  id: ProductGroupId,
  /** How many products it has. */
  products: Schema.Int,
});
export type ProductGroupView = typeof ProductGroupView.Type;
