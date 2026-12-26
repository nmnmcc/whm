/** A fee or commission: a share of what it is charged on, or an amount in the operator's currency. */
import { Schema } from "effect";

import { OwnAmount } from "./OwnAmount.ts";
import * as Rate from "./Rate.ts";

export const Charge = Schema.TaggedUnion({
  Share: { rate: Rate.Share },
  Fixed: { amount: OwnAmount },
});
export type Charge = typeof Charge.Type;
