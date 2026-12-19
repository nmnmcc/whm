/** Extras for services, as staff edit them. */
import { Schema } from "effect";

import { AddonId, ProductId } from "./Ids.ts";
import { Prices } from "./Prices.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";

export const AddonInput = Schema.Struct({
  name: TranslatedLine,
  description: TranslatedNotes,
  taxable: Schema.Boolean,
  /** Whether nobody can order it any more. Who has it keeps it. */
  retired: Schema.Boolean,
  /** The products it is for. */
  products: Schema.UniqueArray(ProductId),
  /** It is billed in the cycle of its service, or else once if it has a price for that. */
  prices: Prices,
});
export type AddonInput = typeof AddonInput.Type;

export const AddonView = Schema.Struct({ ...AddonInput.fields, id: AddonId });
export type AddonView = typeof AddonView.Type;

/** A line in the list of add-ons. */
export const AddonEntry = Schema.Struct({
  id: AddonId,
  name: TranslatedLine,
  retired: Schema.Boolean,
  /** For how many products it is, and how many services have it. */
  products: Schema.Int,
  services: Schema.Int,
});
export type AddonEntry = typeof AddonEntry.Type;
