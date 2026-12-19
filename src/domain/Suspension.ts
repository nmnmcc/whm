/** Why a service is suspended. Only what was suspended for an unpaid renewal is lifted by paying. */
import { Schema } from "effect";

export const Suspension = Schema.TaggedUnion({
  Overdue: {},
  /** In the words of the staff, which the customer reads. */
  Staff: { note: Schema.String },
});
export type Suspension = typeof Suspension.Type;
