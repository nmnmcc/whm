/** The orders of customers, for staff. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { OrderId } from "../Ids.ts";
import { StaffOrderEntry, StaffOrderFilter, StaffOrderView, Withdrawal } from "../Orders.ts";
import { Page } from "../Page.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: OrderId };

export class StaffOrdersApi extends HttpApiGroup.make("staffOrders")
  .add(
    HttpApiEndpoint.get("list", "/orders", { query: StaffOrderFilter, success: Page(StaffOrderEntry), error }),
    HttpApiEndpoint.get("get", "/orders/:id", { params, success: StaffOrderView, error }),
    /** Sets up what waits for the order to be accepted. */
    HttpApiEndpoint.post("accept", "/orders/:id/acceptance", { params, error }),
    /** Ends everything that came of the order. */
    HttpApiEndpoint.post("withdraw", "/orders/:id/withdrawal", {
      params,
      payload: Schema.Struct({ as: Withdrawal }),
      error,
    }),
  )
  .annotate(NeedsOfStaff, "orders")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
