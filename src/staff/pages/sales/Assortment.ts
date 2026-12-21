/** What staff can sell to a customer, for the pages on which they do. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class GetAssortment extends UiHttpApi.QueryService<GetAssortment>()("staff/GetAssortment", {
  ...queries,
  group: "selling",
  endpoint: "assortment",
}) {}
