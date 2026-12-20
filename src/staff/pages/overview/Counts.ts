/** What waits for the staff, which more than one page wants to know. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

/** How far a new installation has come. */
export class GetFirstSteps extends UiHttpApi.QueryService<GetFirstSteps>()("staff/GetFirstSteps", {
  ...queries,
  group: "overview",
  endpoint: "firstSteps",
}) {}

export class GetCounts extends UiHttpApi.QueryService<GetCounts>()("staff/GetCounts", {
  ...queries,
  group: "overview",
  endpoint: "counts",
}) {}
