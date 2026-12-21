import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { Forbidden } from "#domain/Errors";
import type { OrderId } from "#domain/Ids";
import { grants } from "#domain/Permission";

import * as Acceptance from "../Acceptance.ts";
import { inquiry, operation } from "../Operation.ts";
import * as OrderLabels from "../OrderLabels.ts";
import * as Orders from "../Orders.ts";
import * as Several from "../Several.ts";
import * as Store from "../Store.ts";
import * as Withdrawals from "../Withdrawals.ts";
import { changeOwn, readOwn } from "./Account.ts";
import { explained } from "./Elsewhere.ts";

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

/** Whoever may pay back money does not thereby get to withdraw orders. */
const mayWithdraw = Effect.flatMap(CurrentStaff, ({ session: { permissions } }) =>
  grants(permissions, "orders") ? Effect.void : Effect.fail(new Forbidden()),
);

/** Runs an operation on the account whose order it is. */
const on = <A, E, R>(id: OrderId, effect: Effect.Effect<A, E, R>) => operation(Orders.withOwnerOf(id)(effect));

export const StaffOrdersLive = HttpApiBuilder.group(Api, "staffOrders", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(Orders.staffList(query)),
    get: ({ params }) => inquiry(Orders.staffView(params.id)),
    accept: ({ params: { id }, payload }) => on(id, Acceptance.accept(id, payload)),
    withdraw: ({ params: { id }, payload }) => Effect.asVoid(on(id, Withdrawals.withdraw(id, payload))),
    refund: ({ params, payload }) => Effect.andThen(mayWithdraw, explained(Withdrawals.refund(params.id, payload))),
    reopen: ({ params: { id } }) => on(id, Withdrawals.reopen(id)),
    remove: ({ params: { id } }) => on(id, Withdrawals.remove(id)),
    label: ({ params: { id }, payload }) => on(id, OrderLabels.give(id, payload.labelId)),
    attribute: ({ params: { id }, payload }) => on(id, Orders.attribute(id, payload)),
    acceptSeveral: ({ payload }) => Several.each(payload.orders, (id) => on(id, Acceptance.accept(id))),
    withdrawSeveral: ({ payload: { orders, ...withdrawal } }) =>
      Several.each(orders, (id) => on(id, Withdrawals.withdraw(id, withdrawal))),
    removeSeveral: ({ payload }) => Several.each(payload.orders, (id) => on(id, Withdrawals.remove(id))),
    labels: () => inquiry(OrderLabels.list),
    addLabel: ({ payload }) => operation(OrderLabels.add(payload)),
    editLabel: ({ params, payload }) => operation(OrderLabels.edit(params.id, payload)),
    removeLabel: ({ params }) => operation(OrderLabels.remove(params.id)),
  }),
);
