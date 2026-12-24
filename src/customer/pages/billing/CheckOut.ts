import { UiHttpApi } from "effect/ui";

import { changing } from "#components/Everything";

import { commands } from "../../Client.ts";

/** Begins a payment at a processor. This changes nothing that a page shows, unless the credit pays a part of it. */
export class CheckOut extends UiHttpApi.CommandService<CheckOut>()("customer/CheckOut", {
  ...commands,
  group: "billing",
  endpoint: "checkOut",
  invalidates: ({ payload }) => (payload.credit === undefined ? [] : changing.invalidates()),
}) {}
