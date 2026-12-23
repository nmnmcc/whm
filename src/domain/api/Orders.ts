/** The orders of the account. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused, TooMany } from "../Errors.ts";
import { OrderId } from "../Ids.ts";
import { OrderEntry, OrderFilter, OrderView, Placed, Placement, RenewalOrder } from "../Orders.ts";
import { PaidOrder } from "../Others.ts";
import { Page } from "../Page.ts";
import { AreaOfCustomer, CustomerAccess, HumanCheck, NeedsOfCustomer, ProvenHuman } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];

export class OrdersApi extends HttpApiGroup.make("orders")
  .add(
    /** The orders of the account, the newest first. */
    HttpApiEndpoint.get("list", "/orders", { query: OrderFilter, success: Page(OrderEntry), error }),
    /** Orders what is in the cart, and answers with the invoice to pay. */
    HttpApiEndpoint.post("place", "/orders", { payload: Placement, success: Placed, error: limited })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, ["checkout"])
      .annotate(NeedsOfCustomer, "orders"),
    /**
     * Orders the renewal of domains and services of the account before they are invoiced, and answers with the invoice
     * to pay. A renewal of a domain that is invoiced already is billed by the order instead.
     */
    HttpApiEndpoint.post("renew", "/renewals", { payload: RenewalOrder, success: Placed, error: limited }).annotate(
      NeedsOfCustomer,
      "orders",
    ),
    /** An order. */
    HttpApiEndpoint.get("get", "/orders/:id", { params: { id: OrderId }, success: OrderView, error }),
    /**
     * Answers which orders were paid and not told of yet, and counts them as told. The scripts of the operator measure
     * with that what an advertisement has brought.
     */
    HttpApiEndpoint.post("tellPaid", "/orders/paid", { success: Schema.Array(PaidOrder), error }).annotate(
      NeedsOfCustomer,
      "orders",
    ),
  )
  .annotate(AreaOfCustomer, "orders")
  .middleware(CustomerAccess) {}
