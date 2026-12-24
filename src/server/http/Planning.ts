import { Array, Effect, Result } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";
import { type Assigning, needsOfHanding } from "#domain/Workbench";

import * as Calendar from "../Calendar.ts";
import * as Colleagues from "../Colleagues.ts";
import * as Notes from "../Notes.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Todos from "../Todos.ts";
import * as Workbench from "../Workbench.ts";
import { permitted } from "./Access.ts";

/** Makes sure that somebody may give away what they name, before any of it is. */
const mayHand = ({ entries }: Pick<Assigning, "entries">) =>
  permitted(
    ...Array.filterMap(entries, ({ kind }) => {
      const need = needsOfHanding[kind];
      return need === "any" ? Result.failVoid : Result.succeed(need);
    }),
  );

export const PlanningLive = HttpApiBuilder.group(Api, "planning", (handlers) =>
  handlers.handleAll({
    todos: ({ query }) => inquiry(Todos.list(query)),
    todo: ({ params }) => inquiry(Todos.view(params.id)),
    addTodo: ({ payload }) => operation(Todos.add(payload)),
    editTodo: ({ params, payload }) => operation(Todos.change(params.id, payload)),
    todoLog: ({ params, query }) => inquiry(Todos.log(params.id, query.before)),
    settleStep: ({ params, payload }) => operation(Todos.settleStep(params.id, params.stepId, payload.isDone)),
    settleTodos: ({ payload }) => operation(Todos.settle(payload)),
    removeTodo: ({ params }) => operation(Todos.remove(params.id)),
    calendar: ({ query }) => inquiry(Calendar.days(query)),
    event: ({ params }) => inquiry(Calendar.event(params.id)),
    addEvent: ({ payload }) => operation(Calendar.add(payload)),
    editEvent: ({ params, payload }) => operation(Calendar.edit(params.id, payload)),
    removeEvent: ({ params }) => operation(Calendar.remove(params.id)),
    assignees: ({ query }) => inquiry(Colleagues.able(query.kind ?? "Todo")),
    queue: ({ query }) => inquiry(Workbench.list(query)),
    queueCounts: ({ query }) => inquiry(Workbench.counts(query)),
    queueDone: ({ query }) => inquiry(Workbench.done(query)),
    assignWork: ({ payload }) => Effect.andThen(mayHand(payload), Workbench.assign(payload)),
    scheduleWork: ({ payload }) => Effect.andThen(mayHand(payload), Workbench.schedule(payload)),
    lookAtQueue: ({ payload }) => operation(Workbench.lookAt(payload.look)),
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
