/** What staff do with several orders of the list at once. */
import { Component, UiHttpApi } from "effect/ui";

import { OrderId } from "#domain/Ids";
import type { WithdrawnStatus } from "#domain/Orders";

import { commands } from "../../Client.ts";
import * as Several from "../../Several.ts";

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

export const RemoveOrders = Several.work("RemoveOrders", OrderId, {
  command: Remove,
  args: (orders) => ({ payload: { orders } }),
  needs: "orders.delete",
}).pipe(Component.provide(Remove.layer));
