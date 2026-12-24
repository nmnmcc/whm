/** The buttons that take back what was to become of a service. */
import { Component, UiHttpApi } from "effect/ui";

import * as Action from "#components/Action";
import { ServiceId } from "#domain/Ids";

import { commands } from "../../Client.ts";

const group = "staffServices";

class DismissCancellation extends UiHttpApi.CommandService<DismissCancellation>()("staff/DismissCancellation", {
  ...commands,
  group,
  endpoint: "dismissCancellation",
}) {}
class WithdrawChange extends UiHttpApi.CommandService<WithdrawChange>()("staff/WithdrawChange", {
  ...commands,
  group,
  endpoint: "withdrawChange",
}) {}

/** The service goes on. */
export const DismissButton = Action.make("DismissButton", ServiceId, {
  command: DismissCancellation,
  args: (id) => ({ params: { id } }),
}).pipe(Component.provide(DismissCancellation.layer));

/** The service keeps the plan that it has. */
export const KeepButton = Action.make("KeepPlanButton", ServiceId, {
  command: WithdrawChange,
  args: (id) => ({ params: { id } }),
}).pipe(Component.provide(WithdrawChange.layer));
