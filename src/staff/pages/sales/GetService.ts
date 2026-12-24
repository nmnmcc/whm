/** A service and its course, for its own page and for the others that are about it. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

const group = "staffServices";

export class GetService extends UiHttpApi.QueryService<GetService>()("staff/GetService", {
  ...queries,
  group,
  endpoint: "get",
}) {}

/** What it costs, what comes next, and who reads the mails about it. */
export class GetCourse extends UiHttpApi.QueryService<GetCourse>()("staff/GetServiceCourse", {
  ...queries,
  group,
  endpoint: "course",
}) {}
