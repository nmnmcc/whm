/** What the pages about the keys of an administrator share. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export const group = "staffSignIn";

export class ListOwnKeys extends UiHttpApi.QueryService<ListOwnKeys>()("staff/ListOwnKeys", {
  ...queries,
  group,
  endpoint: "keys",
}) {}
