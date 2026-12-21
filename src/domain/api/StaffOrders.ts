/** The orders of customers, for staff. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Forbidden, NotFound, Refused } from "../Errors.ts";
import { OrderId, OrderLabelId } from "../Ids.ts";
import {
  Acceptance,
  Attribution,
  OrderLabel,
  OrderLabelInput,
  Reimbursement,
  StaffOrderEntry,
  StaffOrderFilter,
  StaffOrderView,
  Withdrawal,
} from "../Orders.ts";
import { Page } from "../Page.ts";
import { Refusals, some } from "../Several.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: OrderId };
const label = { id: OrderLabelId };
const orders = some(OrderId);
/** What is done to each of several orders. Those that were refused are left as they were. */
const several = { success: Refusals(OrderId), error };

export class StaffOrdersApi extends HttpApiGroup.make("staffOrders")
  .add(
    HttpApiEndpoint.get("list", "/orders", { query: StaffOrderFilter, success: Page(StaffOrderEntry), error }),
    HttpApiEndpoint.get("get", "/orders/:id", { params, success: StaffOrderView, error }),
    /** Sets up what waits for the order to be accepted. */
    HttpApiEndpoint.post("accept", "/orders/:id/acceptance", { params, payload: Acceptance, error }),
    /** Cancels the order or marks it as fraud, with what was not set up yet. */
    HttpApiEndpoint.post("withdraw", "/orders/:id/withdrawal", { params, payload: Withdrawal, error }),
    /** Withdraws the order and gives back what was paid for what goes with it. This needs `orders` as well. */
    HttpApiEndpoint.post("refund", "/orders/:id/refund", {
      params,
      payload: Reimbursement,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "billing.refunds"),
    /** Has the order wait for staff again. What was withdrawn with it is invoiced again if it is not paid. */
    HttpApiEndpoint.post("reopen", "/orders/:id/reopening", { params, error }),
    /** Deletes an order that was withdrawn, with what never ran. */
    HttpApiEndpoint.delete("remove", "/orders/:id", { params, error }),
    /** Gives the order one of the statuses of the operator, or takes that away. */
    HttpApiEndpoint.put("label", "/orders/:id/label", {
      params,
      payload: Schema.Struct({ labelId: Schema.NullOr(OrderLabelId) }),
      error,
    }),
    /** Says which affiliate has brought the order, or that none has. */
    HttpApiEndpoint.put("attribute", "/orders/:id/affiliate", { params, payload: Attribution, error }).annotate(
      NeedsOfStaff,
      "billing",
    ),

    HttpApiEndpoint.post("acceptSeveral", "/order-acceptances", { payload: Schema.Struct({ orders }), ...several }),
    HttpApiEndpoint.post("withdrawSeveral", "/order-withdrawals", {
      payload: Schema.Struct({ orders, ...Withdrawal.fields }),
      ...several,
    }),
    HttpApiEndpoint.post("removeSeveral", "/order-removals", { payload: Schema.Struct({ orders }), ...several }),

    HttpApiEndpoint.get("labels", "/order-labels", { success: Schema.Array(OrderLabel), error }),
    HttpApiEndpoint.post("addLabel", "/order-labels", { payload: OrderLabelInput, error }).annotate(
      NeedsOfStaff,
      "settings",
    ),
    HttpApiEndpoint.put("editLabel", "/order-labels/:id", {
      params: label,
      payload: OrderLabelInput,
      error,
    }).annotate(NeedsOfStaff, "settings"),
    /** Orders that have it keep the status that it counts as. */
    HttpApiEndpoint.delete("removeLabel", "/order-labels/:id", { params: label, error }).annotate(
      NeedsOfStaff,
      "settings",
    ),
  )
  .annotate(NeedsOfStaff, "orders")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
