import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import { inquiry, operation } from "../Operation.ts";
import * as Orders from "../Orders.ts";
import * as Store from "../Store.ts";
import { changeOwn, readOwn } from "./Account.ts";

export const OrdersLive = HttpApiBuilder.group(Api, "orders", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => readOwn(Orders.list(query)),
    place: ({ payload }) =>
      Store.confirm(payload.cart).pipe(
        Effect.andThen(changeOwn(Orders.place(payload))),
        Effect.map(({ invoice, order: { id, number } }) => ({ id, number, invoice })),
      ),
    get: ({ params }) => readOwn(Orders.view(params.id)),
    tellPaid: () => changeOwn(Orders.tellPaid),
  }),
);

export const StaffOrdersLive = HttpApiBuilder.group(Api, "staffOrders", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Orders.staffList(query)),
    get: ({ params }) => inquiry(Orders.staffView(params.id)),
    accept: ({ params }) => operation(Orders.withOwnerOf(params.id)(Orders.accept(params.id))),
    withdraw: ({ params, payload }) => operation(Orders.withOwnerOf(params.id)(Orders.withdraw(params.id, payload.as))),
  }),
);
