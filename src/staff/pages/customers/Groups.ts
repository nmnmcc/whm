import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class ListGroups extends UiHttpApi.QueryService<ListGroups>()("staff/ListCustomerGroups", {
  ...queries,
  group: "customers",
  endpoint: "groups",
}) {}
