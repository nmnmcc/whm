/** Asks for an order, and takes one back that is not paid. */
import { Component, UiHttpApi } from "effect/ui";

import * as Action from "#components/Action";
import { OrderId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";

export class GetOrder extends UiHttpApi.QueryService<GetOrder>()("customer/GetOrder", {
  ...queries,
  group: "orders",
  endpoint: "get",
}) {}
class CancelOrder extends UiHttpApi.CommandService<CancelOrder>()("customer/CancelOrder", {
  ...commands,
  group: "orders",
  endpoint: "cancel",
}) {}

export const CancelButton = Action.make("CancelOrder", OrderId, {
  command: CancelOrder,
  args: (id) => ({ params: { id } }),
}).pipe(Component.provide(CancelOrder.layer));
