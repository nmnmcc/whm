/** The people who may use the account besides its owner, for each page that names them. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class ListContacts extends UiHttpApi.QueryService<ListContacts>()("customer/ListContacts", {
  ...queries,
  group: "account",
  endpoint: "contacts",
}) {}
