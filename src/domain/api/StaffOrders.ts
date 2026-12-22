/** The orders of customers, for staff. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Forbidden, NotFound, Refused } from "../Errors.ts";
import { OrderId, OrderLabelId } from "../Ids.ts";
import {
  Acceptance,
  Attribution,
  NameInOrder,
  OrderLabel,
  OrderLabelInput,
  OrderSequence,
  Reimbursement,
  StaffOrderEntry,
  StaffOrderFilter,
  StaffOrderView,
  Withdrawal,
} from "../Orders.ts";
import { Refusals, some } from "../Several.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: OrderId };
const label = { id: OrderLabelId };
const orders = some(OrderId);
/** What is done to each of several orders. Those that were refused are left as they were. */
const several = { success: Refusals(OrderId), error };

export class StaffOrdersApi extends HttpApiGroup.make("staffOrders")
  .add(
    /** The orders, the newest first unless another order is asked for. */
    HttpApiEndpoint.get("list", "/orders", {
      query: StaffOrderFilter,
      success: OrderSequence.Part(StaffOrderEntry),
      error,
    }),
    /**
     * An order, with what still waits to be set up, its affiliate, its label, and the address from which it was
     * placed.
     */
    HttpApiEndpoint.get("get", "/orders/:id", { params, success: StaffOrderView, error }),
    /** Asks registries and name servers about the names in the order, which can take some seconds. */
    HttpApiEndpoint.get("names", "/orders/:id/names", { params, success: Schema.Array(NameInOrder), error }),
    /** Sets up what waits for the order to be accepted. */
    HttpApiEndpoint.post("accept", "/orders/:id/acceptance", { params, payload: Acceptance, error }).annotate(
      NeedsOfStaff,
      "orders.change",
    ),
    /**
     * Cancels the order or marks it as fraud, with what was not set up yet. To have what runs deleted needs
     * `services.commands` too.
     */
    HttpApiEndpoint.post("withdraw", "/orders/:id/withdrawal", {
      params,
      payload: Withdrawal,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "orders.change"),
    /** Withdraws the order and gives back what was paid for what goes with it. This needs what that needs as well. */
    HttpApiEndpoint.post("refund", "/orders/:id/refund", {
      params,
      payload: Reimbursement,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "billing.refunds"),
    /** Has the order wait for staff again. What was withdrawn with it is invoiced again if it is not paid. */
    HttpApiEndpoint.post("reopen", "/orders/:id/reopening", { params, error }).annotate(NeedsOfStaff, "orders.change"),
    /** Deletes an order that was withdrawn, with what never ran. */
    HttpApiEndpoint.delete("remove", "/orders/:id", { params, error }).annotate(NeedsOfStaff, "orders.delete"),
    /** Gives the order one of the statuses of the operator, or takes that away. */
    HttpApiEndpoint.put("label", "/orders/:id/label", {
      params,
      payload: Schema.Struct({ labelId: Schema.NullOr(OrderLabelId) }),
      error,
    }).annotate(NeedsOfStaff, "orders.change"),
    /** Says which affiliate has brought the order, or that none has. */
    HttpApiEndpoint.put("attribute", "/orders/:id/affiliate", { params, payload: Attribution, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),

    /** Accepts several orders, each by itself. The answer has those that were refused. */
    HttpApiEndpoint.post("acceptSeveral", "/order-acceptances", {
      payload: Schema.Struct({ orders }),
      ...several,
    }).annotate(NeedsOfStaff, "orders.change"),
    /** Withdraws several orders, each by itself. The answer has those that were refused. */
    HttpApiEndpoint.post("withdrawSeveral", "/order-withdrawals", {
      payload: Schema.Struct({ orders, ...Withdrawal.fields }),
      ...several,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "orders.change"),
    /** Deletes several orders that were withdrawn, each by itself. The answer has those that were refused. */
    HttpApiEndpoint.post("removeSeveral", "/order-removals", {
      payload: Schema.Struct({ orders }),
      ...several,
    }).annotate(NeedsOfStaff, "orders.delete"),

    /** The labels that orders can have. */
    HttpApiEndpoint.get("labels", "/order-labels", { success: Schema.Array(OrderLabel), error }),
    /** Adds a label that orders can have. */
    HttpApiEndpoint.post("addLabel", "/order-labels", { payload: OrderLabelInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Changes a label that orders can have. */
    HttpApiEndpoint.put("editLabel", "/order-labels/:id", {
      params: label,
      payload: OrderLabelInput,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Orders that have it keep the status that it counts as. */
    HttpApiEndpoint.delete("removeLabel", "/order-labels/:id", { params: label, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
  )
  .annotate(AreaOfStaff, "orders")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
