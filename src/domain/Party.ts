/** The seller or the buyer on an invoice, written out as the invoice shows them. */
import { Schema } from "effect";

import { CountryCode } from "./Text.ts";

export const Party = Schema.Struct({
  name: Schema.String,
  company: Schema.String,
  taxId: Schema.String,
  country: Schema.NullOr(CountryCode),
  /** The lines of the address, in the order of its country. */
  address: Schema.Array(Schema.String),
});
export type Party = typeof Party.Type;
