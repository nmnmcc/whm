/** What the pages about renewals ask for. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class GetOutlook extends UiHttpApi.QueryService<GetOutlook>()("customer/GetOutlook", {
  ...queries,
  group: "account",
  endpoint: "renewals",
}) {}
