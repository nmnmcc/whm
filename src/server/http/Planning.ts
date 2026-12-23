import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Calendar from "../Calendar.ts";
import * as Notes from "../Notes.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Todos from "../Todos.ts";

export const PlanningLive = HttpApiBuilder.group(Api, "planning", (handlers) =>
  handlers.handleAll({
    todos: ({ query }) => inquiry(Todos.list(query)),
    todo: ({ params }) => inquiry(Todos.view(params.id)),
    addTodo: ({ payload }) => operation(Todos.add(payload)),
    editTodo: ({ params, payload }) => operation(Todos.edit(params.id, payload)),
    moveTodo: ({ params, payload }) => operation(Todos.move(params.id, payload.status)),
    setTodoSteps: ({ params, payload }) => operation(Todos.setSteps(params.id, payload.steps)),
    removeTodo: ({ params }) => operation(Todos.remove(params.id)),
    calendar: ({ query }) => inquiry(Calendar.days(query)),
    event: ({ params }) => inquiry(Calendar.event(params.id)),
    addEvent: ({ payload }) => operation(Calendar.add(payload)),
    editEvent: ({ params, payload }) => operation(Calendar.edit(params.id, payload)),
    removeEvent: ({ params }) => operation(Calendar.remove(params.id)),
    assignees: () => inquiry(Todos.assignees),
    board: ({ query }) => inquiry(Notes.board(query)),
    boardRoles: () => inquiry(Notes.roles),
    addNote: ({ payload }) => operation(Notes.add(payload)),
    editNote: ({ params, payload }) => operation(Notes.edit(params.id, payload)),
    removeNote: ({ params }) => operation(Notes.remove(params.id)),
    notebook: () => inquiry(Notes.notebook),
    write: ({ payload }) => operation(Notes.write(payload)),
    notebookOf: ({ params }) => inquiry(Notes.notebookOf(params.id)),
  }),
);
