/** What waits for the staff, which more than one page wants to know. */
import { UiHttpApi } from "effect/ui";

import { commands, queries } from "../../Client.ts";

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

/** How the first page is arranged. */
export class GetArrangement extends UiHttpApi.QueryService<GetArrangement>()("staff/GetArrangement", {
  ...queries,
  group: "overview",
  endpoint: "arrangement",
}) {}

export class Arrange extends UiHttpApi.CommandService<Arrange>()("staff/Arrange", {
  ...commands,
  group: "overview",
  endpoint: "arrange",
}) {}
