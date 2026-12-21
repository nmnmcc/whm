import { UiHttpApi } from "effect/ui";

import { commands } from "../../Client.ts";

/** Begins a payment at a processor. This changes nothing that a page shows. */
export class CheckOut extends UiHttpApi.CommandService<CheckOut>()("customer/CheckOut", {
  ...commands,
  group: "billing",
  endpoint: "checkOut",
  invalidates: () => [],
}) {}
