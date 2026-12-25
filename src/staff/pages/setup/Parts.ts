/** What several pages of the setup ask for. */
import { UiHttpApi } from "effect/ui";

import { commands, queries } from "../../Client.ts";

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
export class ListRegistrars extends UiHttpApi.QueryService<ListRegistrars>()("staff/ListRegistrars", {
  ...queries,
  group: "setup",
  endpoint: "registrars",
}) {}
export class ListAuthorities extends UiHttpApi.QueryService<ListAuthorities>()("staff/ListAuthorities", {
  ...queries,
  group: "setup",
  endpoint: "authorities",
}) {}
export class ListAccessPoints extends UiHttpApi.QueryService<ListAccessPoints>()("staff/ListAccessPoints", {
  ...queries,
  group: "setup",
  endpoint: "accessPoints",
}) {}
export class ListGateways extends UiHttpApi.QueryService<ListGateways>()("staff/ListGateways", {
  ...queries,
  group: "setup",
  endpoint: "gateways",
}) {}
export class SaveWay extends UiHttpApi.CommandService<SaveWay>()("staff/SaveWay", {
  ...commands,
  group: "setup",
  endpoint: "saveWay",
}) {}
export class ArrangeWays extends UiHttpApi.CommandService<ArrangeWays>()("staff/ArrangeWays", {
  ...commands,
  group: "setup",
  endpoint: "arrangeWays",
}) {}
/** Every connection with another system, whatever kind it is of. */
export class ListConnections extends UiHttpApi.QueryService<ListConnections>()("staff/ListConnections", {
  ...queries,
  group: "connections",
  endpoint: "list",
}) {}
