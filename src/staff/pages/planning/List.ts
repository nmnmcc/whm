/** The to-dos and the notes on the board, which the first page shows too. */
import { UiHttpApi } from "effect/ui";

import { queries } from "../../Client.ts";

export class ListTodos extends UiHttpApi.QueryService<ListTodos>()("staff/ListTodos", {
  ...queries,
  group: "planning",
  endpoint: "todos",
}) {}
export class ListNotes extends UiHttpApi.QueryService<ListNotes>()("staff/ListNotes", {
  ...queries,
  group: "planning",
  endpoint: "board",
}) {}
