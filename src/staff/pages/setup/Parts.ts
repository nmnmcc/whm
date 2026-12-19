/** What several pages of the setup ask for. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class GetSettings extends UiHttpApi.QueryService<GetSettings>()("staff/GetSettings", {
  ...queries,
  group: "setup",
  endpoint: "settings",
}) {}
export class ListRoles extends UiHttpApi.QueryService<ListRoles>()("staff/ListRoles", {
  ...queries,
  group: "admins",
  endpoint: "roles",
}) {}
