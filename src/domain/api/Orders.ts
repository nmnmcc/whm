/** The orders of the account. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { OrderId } from "../Ids.ts";
import { OrderEntry, OrderFilter, OrderView, Placed, Placement } from "../Orders.ts";
import { Page } from "../Page.ts";
import { CustomerAccess, HumanCheck, NeedsOfCustomer, ProvenHuman } from "./Access.ts";

const error = [Refused, NotFound];

export class OrdersApi extends HttpApiGroup.make("orders")
  .add(
    HttpApiEndpoint.get("list", "/orders", { query: OrderFilter, success: Page(OrderEntry), error }),
    HttpApiEndpoint.post("place", "/orders", { payload: Placement, success: Placed, error })
      .middleware(HumanCheck)
      .annotate(ProvenHuman, "checkout"),
    HttpApiEndpoint.get("get", "/orders/:id", { params: { id: OrderId }, success: OrderView, error }),
  )
  .annotate(NeedsOfCustomer, "orders")
  .middleware(CustomerAccess) {}
