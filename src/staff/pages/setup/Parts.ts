/** What several pages of the setup ask for. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class GetSettings extends UiHttpApi.QueryService<GetSettings>()("staff/GetSettings", {
  ...queries,
  group: "setup",
  endpoint: "settings",
}) {}
/** What of the rules waits to be published. */
export class GetSettingsDraft extends UiHttpApi.QueryService<GetSettingsDraft>()("staff/GetSettingsDraft", {
  ...queries,
  group: "setup",
  endpoint: "settingsDraft",
}) {}
/** What is set up besides the rules. */
export class GetSetupState extends UiHttpApi.QueryService<GetSetupState>()("staff/GetSetupState", {
  ...queries,
  group: "setup",
  endpoint: "state",
}) {}
export class ListAdmins extends UiHttpApi.QueryService<ListAdmins>()("staff/ListAdmins", {
  ...queries,
  group: "admins",
  endpoint: "list",
}) {}
export class ListRoles extends UiHttpApi.QueryService<ListRoles>()("staff/ListRoles", {
  ...queries,
  group: "admins",
  endpoint: "roles",
}) {}
export class ListTaxRules extends UiHttpApi.QueryService<ListTaxRules>()("staff/ListTaxRules", {
  ...queries,
  group: "setup",
  endpoint: "taxRules",
}) {}
/** The rules that the European Union asks for and that are not there yet. */
export class GetUnionRules extends UiHttpApi.QueryService<GetUnionRules>()("staff/GetUnionTaxRules", {
  ...queries,
  group: "setup",
  endpoint: "unionTaxRules",
}) {}
