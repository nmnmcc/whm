/** What some typical customers pay for a product, with the taxes and discounts of each. */
import { Schema } from "effect";

import { Amount } from "./Amount.ts";
import { Cycle } from "./Cycle.ts";
import { CustomerGroupId } from "./Ids.ts";
import { Currency } from "./Money.ts";
import { Rate } from "./Rate.ts";
import { CountryCode } from "./Text.ts";
import { TranslatedNotes } from "./Translated.ts";

export const TypicalCustomer = Schema.TaggedUnion({
  /** Someone who buys for themselves. Without a country they are where the operator is, who has not said where that is. */
  Person: { country: Schema.NullOr(CountryCode) },
  /** A company in another country than the operator, whose tax number was confirmed. */
  Company: { country: CountryCode },
  /** Someone of a group with a discount, in the country of the operator. */
  Member: { groupId: CustomerGroupId, group: Schema.String },
});
export type TypicalCustomer = typeof TypicalCustomer.Type;

const ProductCharge = Schema.Struct({
  customer: TypicalCustomer,
  /** The taxes in the total. One of nothing at all is the reason why none is charged. */
  taxes: Schema.Array(Schema.Struct({ name: TranslatedNotes, rate: Rate })),
  discount: Rate,
  total: Amount,
});
export type ProductCharge = typeof ProductCharge.Type;

export const ProductCharges = Schema.Struct({
  currency: Currency,
  /** For each cycle in which the product can be ordered, the shortest first. */
  cycles: Schema.Array(Schema.Struct({ cycle: Cycle, charges: Schema.Array(ProductCharge) })),
});
export type ProductCharges = typeof ProductCharges.Type;
