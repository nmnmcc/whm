/** How far a new installation has come, which more than one page wants to know. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class GetFirstSteps extends UiHttpApi.QueryService<GetFirstSteps>()("staff/GetFirstSteps", {
  ...queries,
  group: "overview",
  endpoint: "firstSteps",
}) {}
