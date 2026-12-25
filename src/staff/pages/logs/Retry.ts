/** Has work that wsctl gave up tried again, one of it or some at once. */
import { Component, UiHttpApi } from "effect/ui";

import * as Action from "#components/Action";
import { FailureId } from "#domain/Ids";
import { RetryInput } from "#domain/Logs";

import { commands } from "../../Client.ts";

class RetryFailure extends UiHttpApi.CommandService<RetryFailure>()("staff/RetryFailure", {
  ...commands,
  group: "logs",
  endpoint: "retry",
}) {}

export const RetryButton = Action.make("RetryButton", FailureId, {
  command: RetryFailure,
  needs: "settings.change",
  args: (id) => ({ params: { id } }),
}).pipe(Component.provide(RetryFailure.layer));

class RetrySome extends UiHttpApi.CommandService<RetrySome>()("staff/RetrySomeFailures", {
  ...commands,
  group: "logs",
  endpoint: "retryAll",
}) {}

export const RetrySomeButton = Action.make("RetrySomeButton", RetryInput, {
  command: RetrySome,
  needs: "settings.change",
  args: (payload) => ({ payload }),
}).pipe(Component.provide(RetrySome.layer));
