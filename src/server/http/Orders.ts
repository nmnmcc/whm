import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentCustomer, CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { OrderId } from "#domain/Ids";
import type { Refusal } from "#domain/Orders";

import * as Acceptance from "../Acceptance.ts";
import * as Exports from "../Exports.ts";
import * as Judging from "../Judging.ts";
import { inquiry, operation } from "../Operation.ts";
import * as OrderLabels from "../OrderLabels.ts";
import * as OrderList from "../OrderList.ts";
import * as Orders from "../Orders.ts";
import * as Several from "../Several.ts";
import * as StockWaits from "../StockWaits.ts";
import * as Store from "../Store.ts";
import * as Withdrawals from "../Withdrawals.ts";
import { admitted, permitted } from "./Access.ts";
import { changeOwn, readOwn } from "./Account.ts";
import { explained } from "./Elsewhere.ts";
import { send } from "./Reports.ts";

/** What whoever orders is told of it. */
export const told = ({ invoice, order: { id, number } }: Effect.Success<ReturnType<typeof Orders.place>>) => ({
  id,
  number,
  invoice,
});

export const OrdersLive = HttpApiBuilder.group(Api, "orders", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => readOwn(Orders.list(query)),
    summary: () => readOwn(Orders.summary),
    file: ({ query }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) => Effect.map(readOwn(Orders.file(session, query)), send)),
    place: Effect.fnUntraced(function* ({ payload }) {
      // Whoever pays sees what is billed to the account.
      if (payload.payer !== undefined) yield* admitted((yield* CurrentCustomer).session, "billing");
      if (payload.leadsTo !== undefined) {
        // Where the mail of a website goes says which names it has.
        yield* admitted((yield* CurrentCustomer).session, payload.leadsTo.mail ? "services.access" : "services");
      }
      yield* Store.confirm(payload.cart);
      return told(yield* changeOwn(Orders.place(payload)));
    }),
    renew: ({ payload }) => Effect.map(changeOwn(Orders.renew(payload)), told),
    stockWait: ({ params }) => readOwn(StockWaits.own(params.id)),
    awaitStock: ({ params, payload }) => changeOwn(StockWaits.wait(params.id, payload)),
    forgoStock: ({ params }) => changeOwn(StockWaits.leave(params.id)),
    get: ({ params }) => readOwn(Orders.view(params.id)),
    note: ({ params, payload }) => changeOwn(Orders.note(params.id, payload)),
    cancel: ({ params }) => changeOwn(Withdrawals.cancel(params.id)),
    tellPaid: () => changeOwn(Orders.tellPaid),
  }),
);

/** Whoever may refuse orders does not thereby get to pay back money, nor to have panels delete what runs. */
const mayRefuse = ({ endsRunning, money }: Pick<Refusal, "endsRunning" | "money">) =>
  permitted(
    "orders.change",
    ...(money === "keep" ? [] : (["billing.refunds"] as const)),
    ...(endsRunning ? (["services.commands"] as const) : []),
  );

/** Runs an operation on the account whose order it is. */
const on = <A, E, R>(id: OrderId, effect: Effect.Effect<A, E, R>) => operation(Orders.withOwnerOf(id)(effect));

export const StaffOrdersLive = HttpApiBuilder.group(Api, "staffOrders", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(OrderList.list(query)),
    counts: ({ query }) => inquiry(OrderList.counts(query)),
    file: ({ query }) =>
      Effect.flatMap(CurrentStaff, ({ session }) => Effect.map(inquiry(Exports.ofOrders(query, session)), send)),
    get: ({ params }) => inquiry(Orders.staffView(params.id)),
    names: ({ params }) => Judging.namesIn(params.id),
    accept: ({ params: { id }, payload }) => on(id, Acceptance.accept(id, payload)),
    refuse: ({ params, payload }) =>
      Effect.andThen(mayRefuse(payload), explained(Withdrawals.refuse(params.id, payload))),
    reopen: ({ params: { id } }) => on(id, Withdrawals.reopen(id)),
    remove: ({ params: { id } }) => on(id, Withdrawals.remove(id)),
    label: ({ params: { id }, payload }) => on(id, OrderLabels.give(id, payload.labelId)),
    attribute: ({ params: { id }, payload }) => on(id, Orders.attribute(id, payload)),
    acceptSeveral: ({ payload }) => Several.each(payload.orders, (id) => on(id, Acceptance.accept(id))),
    refuseSeveral: ({ payload: { orders, ...refusal } }) =>
      Effect.andThen(
        mayRefuse(refusal),
        Several.each(orders, (id) => explained(Withdrawals.refuse(id, refusal))),
      ),
    foreseeRefusal: ({ payload: { orders, ...refusal } }) =>
      Effect.andThen(mayRefuse(refusal), explained(Withdrawals.foresee(orders, refusal))),
    removeSeveral: ({ payload }) => Several.each(payload.orders, (id) => on(id, Withdrawals.remove(id))),
    labelSeveral: ({ payload: { labelId, orders } }) =>
      Several.each(orders, (id) => on(id, OrderLabels.give(id, labelId))),
    labels: () => inquiry(OrderLabels.list),
    saveLabels: ({ payload }) => operation(OrderLabels.save(payload)),
  }),
);
