/** Several services and domains of a customer at once, for staff. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { HoldingsOrder, HoldingsRefusals } from "../Holdings.ts";
import { CustomerId } from "../Ids.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

export class HoldingsApi extends HttpApiGroup.make("holdings")
  .add(
    /** Does the same with each of them and answers which ones refused it. All others are done then. */
    HttpApiEndpoint.post("work", "/customers/:id/holdings/work", {
      params: { id: CustomerId },
      payload: HoldingsOrder,
      success: HoldingsRefusals,
      error: [Refused, NotFound],
    }).annotate(NeedsOfStaff, "services.change"),
  )
  .annotate(AreaOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
