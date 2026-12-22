/** The statuses that the operator gives to orders. */
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { OrderLabel } from "#domain/Orders";

import { queries } from "../../Client.ts";
import { GroupTag } from "../../Links.ts";

export class ListLabels extends UiHttpApi.QueryService<ListLabels>()("staff/ListOrderLabels", {
  ...queries,
  group: "staffOrders",
  endpoint: "labels",
}) {}

export const LabelTag = <M>(h: Html.H<M>, label: OrderLabel | null) => (label === null ? null : GroupTag(h, label));
