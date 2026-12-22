/** Has work that wsctl gave up tried again. */
import { Component, UiHttpApi } from "effect/ui";

import * as Action from "#components/Action";
import { FailureId } from "#domain/Ids";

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
