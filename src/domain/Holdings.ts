/** What a customer has, when staff give it to another one. */
import { Schema } from "effect";

import { CustomerId } from "./Ids.ts";

/** Says who takes over a service or a domain. */
export const Handover = Schema.Struct({ customerId: CustomerId });
export type Handover = typeof Handover.Type;
