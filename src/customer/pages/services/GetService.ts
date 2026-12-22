/** One service, for each page that is about it. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class GetService extends UiHttpApi.QueryService<GetService>()("customer/GetService", {
  ...queries,
  group: "services",
  endpoint: "get",
}) {}
