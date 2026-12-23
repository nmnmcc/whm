/**
 * Why a service is suspended. Paying lifts only what is for an unpaid renewal,
 * what came with the service that it is an add-on for is lifted with that, and what is for a limit once the month is over.
 */
import { Schema } from "effect";

export const Suspension = Schema.TaggedUnion({
  Overdue: {},
  /** The service that it is an add-on for is suspended. */
  WithParent: {},
  /** Its use of this month has come to what the customer has decided that it may cost. */
  Limit: {},
  /** In the words of the staff, which the customer reads. */
  Staff: { note: Schema.String },
});
export type Suspension = typeof Suspension.Type;
