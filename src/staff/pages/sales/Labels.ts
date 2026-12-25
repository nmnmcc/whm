/** The labels that staff give to orders. */
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Tag } from "#components/Show";
import type { OrderLabel } from "#domain/Orders";

import { queries } from "../../Client.ts";

export class ListLabels extends UiHttpApi.QueryService<ListLabels>()("staff/ListOrderLabels", {
  ...queries,
  group: "staffOrders",
  endpoint: "labels",
}) {}

export const LabelTag = <M>(h: Html.H<M>, label: OrderLabel | null) =>
  label === null ? null : Tag(h, null, label.name);
