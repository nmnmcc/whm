/** The orders of the account. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused, TooMany } from "../Errors.ts";
import { OrderId } from "../Ids.ts";
import { OrderEntry, OrderFilter, OrderView, Placed, Placement } from "../Orders.ts";
import { PaidOrder } from "../Others.ts";
import { Page } from "../Page.ts";
import { AreaOfCustomer, CustomerAccess, HumanCheck, NeedsOfCustomer, ProvenHuman } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];

export class OrdersApi extends HttpApiGroup.make("orders")
  .add(
    HttpApiEndpoint.get("list", "/orders", { query: OrderFilter, success: Page(OrderEntry), error }),
    HttpApiEndpoint.post("place", "/orders", { payload: Placement, success: Placed, error: limited })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "checkout")
      .annotate(NeedsOfCustomer, "orders"),
    HttpApiEndpoint.get("get", "/orders/:id", { params: { id: OrderId }, success: OrderView, error }),
    HttpApiEndpoint.post("tellPaid", "/orders/paid", { success: Schema.Array(PaidOrder), error }).annotate(
      NeedsOfCustomer,
      "orders",
    ),
  )
  .annotate(AreaOfCustomer, "orders")
  .middleware(CustomerAccess) {}
