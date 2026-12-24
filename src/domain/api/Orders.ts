/** The orders of the account. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { NotFound, Refused, TooMany } from "../Errors.ts";
import { OrderId } from "../Ids.ts";
import {
  OrderEntry,
  OrderFilter,
  OrderNotes,
  OrderSelection,
  OrderSummary,
  OrderView,
  Placed,
  Placement,
  RenewalOrder,
} from "../Orders.ts";
import { PaidOrder } from "../Others.ts";
import { Page } from "../Page.ts";
import { AreaOfCustomer, CustomerAccess, HumanCheck, NeedsOfCustomer, ProvenHuman } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { id: OrderId };
const csv = HttpApiSchema.StreamUint8Array({ contentType: "text/csv" });

export class OrdersApi extends HttpApiGroup.make("orders")
  .add(
    /** The orders of the account, the newest first. A change of a running service is one too. */
    HttpApiEndpoint.get("list", "/orders", { query: OrderFilter, success: Page(OrderEntry), error }),
    /** How many orders the account has in each part of that list, and the services and domains that they can be for. */
    HttpApiEndpoint.get("summary", "/orders/summary", { success: OrderSummary, error }),
    /** The same list for a spreadsheet. */
    HttpApiEndpoint.get("file", "/orders/file", { query: OrderSelection, success: csv, error }),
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
    HttpApiEndpoint.get("get", "/orders/:id", { params, success: OrderView, error }),
    /** Changes what the customer has said about an order that nobody has dealt with yet. */
    HttpApiEndpoint.put("note", "/orders/:id/notes", { params, payload: OrderNotes, error }).annotate(
      NeedsOfCustomer,
      "orders",
    ),
    /** Cancels an order together with its invoice, as long as nothing of it is paid, set up or on its way. */
    HttpApiEndpoint.post("cancel", "/orders/:id/cancellation", { params, error }).annotate(NeedsOfCustomer, "orders"),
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
