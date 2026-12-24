/** The services and domains of a customer in one list, and several of them at once, for staff. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  CustomerProduct,
  CustomerProductFilter,
  CustomerProductSelection,
  CustomerProductSummary,
} from "../CustomerProducts.ts";
import { NotFound, Refused } from "../Errors.ts";
import { HoldingsOrder, HoldingsRefusals } from "../Holdings.ts";
import { CustomerId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const params = { id: CustomerId };

export class HoldingsApi extends HttpApiGroup.make("holdings")
  .add(
    /** All that a customer has and had: services, their add-ons, and domains. What goes on comes before what has ended. */
    HttpApiEndpoint.get("ofCustomer", "/customers/:id/products", {
      params,
      query: CustomerProductFilter,
      success: Page(CustomerProduct),
      error: NotFound,
    }),
    /** What a customer pays for all that renews by itself, how many products match, and where they are. */
    HttpApiEndpoint.get("summary", "/customers/:id/product-summary", {
      params,
      query: CustomerProductSelection,
      success: CustomerProductSummary,
      error: NotFound,
    }),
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
