/** How far a to-do is. */
import type { Html } from "effect/ui/html";

import { Status } from "#components/Show";
import type { TodoStatus } from "#domain/Todos";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

const moods = { new: "warn", pending: "quiet", in_progress: "good", postponed: "quiet", done: "good" } as const;

export const TodoState = <M>(h: Html.H<M>, { planning }: StaffTexts, status: TodoStatus) =>
  Status(h, moods[status], planning.todos.names[status]);
