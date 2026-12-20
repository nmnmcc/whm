/** The sections of the store, as staff edit them. */
import { Schema } from "effect";

import { ProductGroupId } from "./Ids.ts";
import { SearchTexts } from "./SearchTexts.ts";
import { Slug } from "./Text.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";

export const ProductGroupInput = Schema.Struct({
  name: TranslatedLine,
  slug: Slug,
  headline: TranslatedNotes,
  /** What search engines show. It stays as it is if it is left out. */
  searchTexts: Schema.optionalKey(SearchTexts),
  /** Whether only those find it who know its address. */
  hidden: Schema.Boolean,
});
export type ProductGroupInput = typeof ProductGroupInput.Type;

export const ProductGroupView = Schema.Struct({
  ...ProductGroupInput.fields,
  id: ProductGroupId,
  searchTexts: SearchTexts,
  /** How many products it has. */
  products: Schema.Int,
});
export type ProductGroupView = typeof ProductGroupView.Type;
