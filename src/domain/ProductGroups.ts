/** The sections of the store, as staff edit them. */
import { Schema, Struct } from "effect";

import { ProductGroupId, ProductId, TraitId } from "./Ids.ts";
import { SearchTexts } from "./SearchTexts.ts";
import { Slug } from "./Text.ts";
import { MaybeLine, TranslatedLine, TranslatedNotes } from "./Translated.ts";

/** Something that the products of a section are compared by, such as "Storage". */
const Trait = Schema.Struct({ id: TraitId, name: TranslatedLine });

/** The product that a section recommends. */
export const Recommendation = Schema.Struct({
  productId: ProductId,
  /** What stands at it, such as "Our favourite". Without it, that is the usual word in the language of the reader. */
  text: MaybeLine,
});
export type Recommendation = typeof Recommendation.Type;

export const ProductGroupInput = Schema.Struct({
  name: TranslatedLine,
  slug: Slug,
  headline: TranslatedNotes,
  /** What search engines show. It stays as it is if it is left out. */
  searchTexts: Schema.optionalKey(SearchTexts),
  /** Whether only those find it who know its address. */
  hidden: Schema.Boolean,
  /**
   * What its products are compared by, in the order of the store. One with an ID stays what it is and is changed, one
   * without is new, and what products have of one that is missing goes with it.
   */
  traits: Schema.Array(Trait.mapFields(Struct.assign({ id: Schema.NullOr(TraitId) }))).check(Schema.isMaxLength(50)),
  recommendation: Schema.NullOr(Recommendation),
});
export type ProductGroupInput = typeof ProductGroupInput.Type;

export const ProductGroupView = Schema.Struct({
  ...ProductGroupInput.fields,
  id: ProductGroupId,
  searchTexts: SearchTexts,
  traits: Schema.Array(Trait),
  /** How many products it has. */
  products: Schema.Int,
});
export type ProductGroupView = typeof ProductGroupView.Type;
