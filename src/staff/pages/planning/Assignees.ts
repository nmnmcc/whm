/** Those to whom something can be given. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class ListAssignees extends UiHttpApi.QueryService<ListAssignees>()("staff/ListAssignees", {
  ...queries,
  group: "planning",
  endpoint: "assignees",
}) {}
