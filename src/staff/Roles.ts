/** The names of all roles, for whatever staff keep for those who have one of them. */
import { UiHttpApi } from "effect/ui";

import { queries } from "./Client.ts";

export class ListRoleNames extends UiHttpApi.QueryService<ListRoleNames>()("staff/ListRoleNames", {
  ...queries,
  group: "planning",
  endpoint: "roleNames",
}) {}
