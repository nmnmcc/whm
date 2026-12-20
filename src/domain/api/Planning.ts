/** What the staff plan and note down among themselves. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { AdminId, BoardNoteId, RoleId, TodoId } from "../Ids.ts";
import { BoardNoteInput, BoardNoteView, Notebook } from "../Notes.ts";
import { Page } from "../Page.ts";
import { Colleague, TodoFilter, TodoInput, TodoView } from "../Todos.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const todo = { id: TodoId };
const note = { id: BoardNoteId };

export class PlanningApi extends HttpApiGroup.make("planning")
  .add(
    /** What is to be done, by the day until which, or what is done, the latest first. */
    HttpApiEndpoint.get("todos", "/todos", { query: TodoFilter, success: Page(TodoView), error }),
    HttpApiEndpoint.post("addTodo", "/todos", { payload: TodoInput, success: TodoId, error }),
    HttpApiEndpoint.put("editTodo", "/todos/:id", { params: todo, payload: TodoInput, error }),
    HttpApiEndpoint.delete("removeTodo", "/todos/:id", { params: todo, error }),
    /** Those to whom something can be given. */
    HttpApiEndpoint.get("colleagues", "/colleagues", { success: Schema.Array(Colleague), error }),
    /** The notes on the board that the one who asks may read. */
    HttpApiEndpoint.get("board", "/board", { success: Schema.Array(BoardNoteView), error }),
    /** The roles that notes can be for. */
    HttpApiEndpoint.get("boardRoles", "/board-roles", {
      success: Schema.Array(Schema.Struct({ id: RoleId, name: Schema.String })),
      error,
    }),
    HttpApiEndpoint.post("addNote", "/board", { payload: BoardNoteInput, success: BoardNoteId, error }),
    HttpApiEndpoint.put("editNote", "/board/:id", { params: note, payload: BoardNoteInput, error }),
    HttpApiEndpoint.delete("removeNote", "/board/:id", { params: note, error }),
    /** The own notebook. */
    HttpApiEndpoint.get("notebook", "/notebook", { success: Notebook, error }),
    HttpApiEndpoint.put("write", "/notebook", { payload: Notebook, error }),
    /** The notebook of somebody else. */
    HttpApiEndpoint.get("notebookOf", "/admins/:id/notebook", {
      params: { id: AdminId },
      success: Schema.Struct({ ...Notebook.fields, name: Schema.String }),
      error,
    }).annotate(NeedsOfStaff, "all"),
  )
  .annotate(NeedsOfStaff, "any")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
