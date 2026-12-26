/** Who pays for a billable item: in which currency and with which taxes, and when they are invoiced next. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class GetBillablePayer extends UiHttpApi.QueryService<GetBillablePayer>()("staff/GetBillablePayer", {
  ...queries,
  group: "staffBilling",
  endpoint: "payer",
}) {}
