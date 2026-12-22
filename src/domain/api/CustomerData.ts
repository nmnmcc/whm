/** What is kept about a customer, as one file. */
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { DataQuery } from "../CustomerData.ts";
import { NotFound, Refused } from "../Errors.ts";
import { CustomerId } from "../Ids.ts";
import { AreaOfStaff, Confirmed, StaffAccess, StaffIdentity } from "./Access.ts";

export class CustomerDataApi extends HttpApiGroup.make("customerData")
  .add(
    /** The parts that are asked for. Every download is in the activity log of the customer. */
    HttpApiEndpoint.get("file", "/customers/:id/data", {
      params: { id: CustomerId },
      query: DataQuery,
      success: HttpApiSchema.StreamUint8Array({ contentType: "application/json" }),
      error: [Refused, NotFound],
    }).middleware(Confirmed),
  )
  // Whoever answers for the data of customers, as they also close their accounts.
  .annotate(AreaOfStaff, "customers.close")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
