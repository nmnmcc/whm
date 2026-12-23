/** What staff do with several orders of the list at once. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Doubt } from "#components/Doubt";
import * as More from "#components/More";
import * as Several from "#components/Several";
import { OrderId } from "#domain/Ids";
import type { WithdrawnStatus } from "#domain/Orders";
import { Refusals } from "#domain/Several";

import { commands } from "../../Client.ts";

class Accept extends UiHttpApi.CommandService<Accept>()("staff/AcceptOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "acceptSeveral",
}) {}
class Withdraw extends UiHttpApi.CommandService<Withdraw>()("staff/WithdrawOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "withdrawSeveral",
}) {}
class Remove extends UiHttpApi.CommandService<Remove>()("staff/RemoveOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "removeSeveral",
}) {}

const withdrawing = (as: WithdrawnStatus) =>
  Several.work(`WithdrawOrders-${as}`, OrderId, {
    command: Withdraw,
    args: (orders) => ({ payload: { orders, as, endsRunning: false } }),
    needs: "orders.change",
  }).pipe(Component.provide(Withdraw.layer));

export const AcceptOrders = Several.work("AcceptOrders", OrderId, {
  command: Accept,
  args: (orders) => ({ payload: { orders } }),
  needs: "orders.change",
}).pipe(Component.provide(Accept.layer));

export const CancelOrders = withdrawing("cancelled");
export const RejectOrders = withdrawing("fraud");

const OrdersMenu = More.make("OrdersMenu", Schema.Array(OrderId), {
  remove: More.doing({
    command: Remove,
    args: (orders: ReadonlyArray<OrderId>) => ({ payload: { orders } }),
    needs: "orders.delete",
  }),
});

/** Deleting them, which nobody needs every day. */
export const RemoveOrders = Html.component({
  name: "RemoveOrders",
  props: Schema.Struct({ subject: Schema.Array(OrderId), label: Schema.String, doubt: Doubt }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ Removed: { refused: Refusals(Schema.String) } }),
})
  .make({
    init: () => null,
    update: { Removed: ($, { refused }) => $.send(Several.Chosen, Several.Worked({ refused })) },
    view: (h) => {
      const { subject, ...entry } = h.props;
      return OrdersMenu(h, {
        props: { subject, entries: [{ ...entry, name: "remove", icon: "delete", isBad: true }] },
        onEmit: { Done: ({ refused }) => ({ _tag: "Removed" as const, refused }) },
      });
    },
  })
  .pipe(Component.provide(Remove.layer));
