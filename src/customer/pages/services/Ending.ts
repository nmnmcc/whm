/** Asks for the end of a service, and takes that back. */
import { UiHttpApi } from "effect/ui";

import { commands } from "../../Client.ts";

export class EndService extends UiHttpApi.CommandService<EndService>()("customer/EndService", {
  ...commands,
  group: "services",
  endpoint: "cancel",
}) {}
export class KeepService extends UiHttpApi.CommandService<KeepService>()("customer/KeepService", {
  ...commands,
  group: "services",
  endpoint: "withdrawCancellation",
}) {}
