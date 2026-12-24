/** The products and the servers to choose from for a service. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class ListPlaces extends UiHttpApi.QueryService<ListPlaces>()("staff/ListPlaces", {
  ...queries,
  group: "staffServices",
  endpoint: "places",
}) {}
