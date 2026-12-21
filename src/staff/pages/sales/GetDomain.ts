/** A domain, for its own page and for those of what its registrar keeps. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class GetDomain extends UiHttpApi.QueryService<GetDomain>()("staff/GetDomain", {
  ...queries,
  group: "staffDomains",
  endpoint: "get",
}) {}
