/** Several services and domains at once, for staff. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { HoldingsOrder, HoldingsRefusals } from "../Holdings.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

export class HoldingsApi extends HttpApiGroup.make("holdings")
  .add(
    /**
     * Does the same with each of them, whosever they are, and answers which ones refused it. All others are done then.
     * An amount is in the currency of their accounts, which must have the same one.
     */
    HttpApiEndpoint.post("work", "/holdings/work", {
      payload: HoldingsOrder,
      success: HoldingsRefusals,
      error: [Refused, NotFound],
    }).annotate(NeedsOfStaff, "services.change"),
  )
  .annotate(AreaOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
