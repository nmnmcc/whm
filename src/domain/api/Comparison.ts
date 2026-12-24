/** The accounts of a server beside the services here, and what staff take over of them. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Comparison, PlannedTakeover, Settled, Settling, Takeover, TakeoverResult } from "../Comparison.ts";
import { Consequences } from "../Consequences.ts";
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
    /**
     * What a takeover would bring with it: new customers, the first invoice of each service, mails. Nothing changes.
     * If none of the accounts could be taken over, it is refused.
     */
    HttpApiEndpoint.post("foreseeTakeover", "/servers/:id/accounts/consequences", {
      params,
      payload: PlannedTakeover,
      success: Consequences,
      error: limited,
    }).annotate(NeedsOfStaff, "services.change"),
    /**
     * Settles differences, each on the side that staff choose: the service says what the server says, or the panel is
     * told what the service says. A service whose account the server does not have ends, without asking the server for
     * anything.
     */
    HttpApiEndpoint.post("settle", "/servers/:id/settlements", {
      params,
      payload: Settling,
      success: Settled,
      error,
    }).annotate(NeedsOfStaff, "services.change"),
    /** Compares the accounts with the services now, as is done every night, and keeps how many differences there are. */
    HttpApiEndpoint.post("check", "/servers/:id/account-checks", { params, error }).annotate(
      NeedsOfStaff,
      "services.change",
    ),
  )
  .annotate(AreaOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
