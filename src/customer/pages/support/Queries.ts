/** What several pages ask of the tickets of the account. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class ListTickets extends UiHttpApi.QueryService<ListTickets>()("customer/ListTickets", {
  ...queries,
  group: "tickets",
  endpoint: "list",
}) {}
