/** What the control panel of a service can do. It may be slow or not answer at all, so the page is there without it. */
import { UiHttpApi } from "effect/ui";

import { outside } from "../../Client.ts";

export class GetAbilities extends UiHttpApi.QueryService<GetAbilities>()("customer/GetAbilities", {
  ...outside,
  group: "services",
  endpoint: "abilities",
  staleTime: "5 minutes",
}) {}
