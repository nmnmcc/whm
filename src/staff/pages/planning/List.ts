/** The to-dos, which the first page shows too. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class ListTodos extends UiHttpApi.QueryService<ListTodos>()("staff/ListTodos", {
  ...queries,
  group: "planning",
  endpoint: "todos",
}) {}
