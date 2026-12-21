/**
 * Why a service is suspended. Paying lifts only what is for an unpaid renewal,
 * and what came with the service that it is an add-on for is lifted with that.
 */
import { Schema } from "effect";

export const Suspension = Schema.TaggedUnion({
  Overdue: {},
  /** The service that it is an add-on for is suspended. */
  WithParent: {},
  /** In the words of the staff, which the customer reads. */
  Staff: { note: Schema.String },
});
export type Suspension = typeof Suspension.Type;
