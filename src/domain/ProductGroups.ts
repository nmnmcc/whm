/** The sections of the store, as staff edit them. */
import { Schema, SchemaIssue, Struct } from "effect";

import { ProductGroupId, ProductId, TraitId } from "./Ids.ts";
import { Measure, PackageLimits } from "./Packages.ts";
import { SearchTexts } from "./SearchTexts.ts";
import { Slug } from "./Text.ts";
import { MaybeLine, TranslatedLine, TranslatedNotes } from "./Translated.ts";

/** Something that the products of a section are compared by, such as "Storage". */
const trait = {
  /** One that is read from the packages can do without a name. It then has the usual one in the language of the reader. */
  name: MaybeLine,
  /**
   * The limit of its package that says how much a product has of it. Where the package of a product is not known, and where
   * there is none, what is entered here holds.
   */
  measure: Schema.NullOr(Measure),
  /** How much a product has of it, such as "10 GB". Without a text it simply has it, and one that is missing has not. */
  values: Schema.Record(ProductId, MaybeLine),
};

const named = Schema.makeFilter(
  ({ measure, name }: { readonly measure: Measure | null; readonly name: typeof MaybeLine.Type }) =>
    measure === null && Struct.keys(name).length === 0
      ? { path: ["name"], issue: new SchemaIssue.MissingKey(undefined) }
      : undefined,
  { expected: "a name", problem: { _tag: "Missing" } },
);

/** What products are compared by, as it is to be. One with an ID stays what it is and is changed, and one without is new. */
export const TraitInput = Schema.Struct({ id: Schema.NullOr(TraitId), ...trait }).check(named);
export type TraitInput = typeof TraitInput.Type;

export const ProductGroupInput = Schema.Struct({
  name: TranslatedLine,
  slug: Slug,
  headline: TranslatedNotes,
  /** What search engines show. It stays as it is if it is left out. */
  searchTexts: Schema.optionalKey(SearchTexts),
  /** Whether only those find it who know its address. */
  hidden: Schema.Boolean,
  /** What its products are compared by, in the order of the store. What products have of one that is missing goes with it. */
  traits: Schema.Array(TraitInput).check(Schema.isMaxLength(50)),
});
export type ProductGroupInput = typeof ProductGroupInput.Type;

export const ProductGroupView = Schema.Struct({
  ...ProductGroupInput.fields,
  id: ProductGroupId,
  searchTexts: SearchTexts,
  traits: Schema.Array(Schema.Struct({ id: TraitId, ...trait })),
  /** What the packages hold that its products are set up with, as far as their servers have told. */
  packages: Schema.Record(ProductId, PackageLimits),
});
export type ProductGroupView = typeof ProductGroupView.Type;

/** A line in the list of sections. */
export const ProductGroupEntry = Schema.Struct({
  id: ProductGroupId,
  name: TranslatedLine,
  slug: Slug,
  hidden: Schema.Boolean,
  /** How many products it has. */
  products: Schema.Int,
});
export type ProductGroupEntry = typeof ProductGroupEntry.Type;
