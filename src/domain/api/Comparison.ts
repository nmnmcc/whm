/** The accounts of a server beside the services here, and what staff take over of them. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Comparison, Correction, Ending, Takeover, TakeoverResult } from "../Comparison.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { ServerId } from "../Ids.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { id: ServerId };

export class ComparisonApi extends HttpApiGroup.make("comparison")
  .add(
    /** Asks the server for all its accounts. */
    HttpApiEndpoint.get("compare", "/servers/:id/accounts", { params, success: Comparison, error }),
    /** Makes services of accounts that only the server has. Customers are found by their address, or made. */
    HttpApiEndpoint.post("takeOver", "/servers/:id/accounts", {
      params,
      payload: Takeover,
      success: TakeoverResult,
      error: limited,
    }).annotate(NeedsOfStaff, "services.change"),
    /** Makes services say what the server says of their accounts. */
    HttpApiEndpoint.post("correct", "/servers/:id/corrections", { params, payload: Correction, error }).annotate(
      NeedsOfStaff,
      "services.change",
    ),
    /** Ends the records of services whose accounts the server does not have, without asking it for anything. */
    HttpApiEndpoint.post("end", "/servers/:id/endings", { params, payload: Ending, error }).annotate(
      NeedsOfStaff,
      "services.change",
    ),
  )
  .annotate(AreaOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
