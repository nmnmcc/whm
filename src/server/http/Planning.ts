import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Notes from "../Notes.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Todos from "../Todos.ts";

export const PlanningLive = HttpApiBuilder.group(Api, "planning", (handlers) =>
  handlers.handleAll({
    todos: ({ query }) => inquiry(Todos.list(query)),
    addTodo: ({ payload }) => operation(Todos.add(payload)),
    editTodo: ({ params, payload }) => operation(Todos.edit(params.id, payload)),
    removeTodo: ({ params }) => operation(Todos.remove(params.id)),
    colleagues: () => inquiry(Todos.colleagues),
    board: () => inquiry(Notes.board),
    boardRoles: () => inquiry(Notes.roles),
    addNote: ({ payload }) => operation(Notes.add(payload)),
    editNote: ({ params, payload }) => operation(Notes.edit(params.id, payload)),
    removeNote: ({ params }) => operation(Notes.remove(params.id)),
    notebook: () => inquiry(Notes.notebook),
    write: ({ payload }) => operation(Notes.write(payload)),
    notebookOf: ({ params }) => inquiry(Notes.notebookOf(params.id)),
  }),
);
