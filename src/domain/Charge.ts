/** A fee or commission: a share of what it is charged on, or a fixed amount. */
import { Schema } from "effect";

import * as Amount from "./Amount.ts";
import * as Rate from "./Rate.ts";

export const Charge = Schema.TaggedUnion({
  Share: { rate: Rate.Share },
  Fixed: { amount: Amount.Price },
});
export type Charge = typeof Charge.Type;

export const on = (charge: Charge, amount: Amount.Amount): Amount.Amount =>
  Charge.match(charge, {
    Share: ({ rate }) => Rate.of(amount, rate),
    Fixed: (fixed) => fixed.amount,
  });
