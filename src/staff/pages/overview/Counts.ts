/** What waits for the staff, which more than one page wants to know. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class GetCounts extends UiHttpApi.QueryService<GetCounts>()("staff/GetCounts", {
  ...queries,
  group: "overview",
  endpoint: "counts",
}) {}
