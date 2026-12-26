import { Array, Effect, Result } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";
import type { CalendarEventInput } from "#domain/Calendar";
import { needsOfView, type ViewedList } from "#domain/SavedViews";
import { type Assigning, needsOfHanding } from "#domain/Workbench";

import * as Calendar from "../Calendar.ts";
import * as Colleagues from "../Colleagues.ts";
import * as Notes from "../Notes.ts";
import { inquiry, operation } from "../Operation.ts";
import * as OwnCalendar from "../OwnCalendar.ts";
import * as SavedViews from "../SavedViews.ts";
import * as Several from "../Several.ts";
import * as Todos from "../Todos.ts";
import * as Workbench from "../Workbench.ts";
import { permitted } from "./Access.ts";
import { address } from "./Whence.ts";

/** Makes sure that somebody may give away what they name, before any of it is. */
const mayHand = ({ entries }: Pick<Assigning, "entries">) =>
  permitted(
    ...Array.filterMap(entries, ({ kind }) => {
      const need = needsOfHanding[kind];
      return need === "any" ? Result.failVoid : Result.succeed(need);
    }),
  );

/** Makes sure that somebody may see a list of which they have or make views. */
const maySee = (list: ViewedList) => {
  const needs = needsOfView[list];
  return needs === "any" ? permitted() : permitted(needs);
};

/** Makes sure that somebody may tell customers of an event, if they want to. */
const mayPublish = ({ publish }: Pick<CalendarEventInput, "publish">) =>
  publish === null ? Effect.void : permitted("content.change");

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
    addEvent: ({ payload }) => Effect.andThen(mayPublish(payload), operation(Calendar.add(payload))),
    editEvent: ({ params, payload }) =>
      Effect.andThen(mayPublish(payload), operation(Calendar.edit(params.id, payload))),
    moveEvent: ({ params, payload }) => operation(Calendar.move(params.id, payload)),
    removeEvent: ({ params }) => operation(Calendar.remove(params.id)),
    assignees: ({ query }) => inquiry(Colleagues.able(query.kind ?? "Todo")),
    queue: ({ query }) => inquiry(Workbench.list(query)),
    queueCounts: ({ query }) => inquiry(Workbench.counts(query)),
    queueDone: ({ query }) => inquiry(Workbench.done(query)),
    assignWork: ({ payload }) => Effect.andThen(mayHand(payload), Workbench.assign(payload)),
    scheduleWork: ({ payload }) => Effect.andThen(mayHand(payload), Workbench.schedule(payload)),
    lookAtQueue: ({ payload }) => operation(Workbench.lookAt(payload.look)),
    views: ({ query: { list } }) => Effect.andThen(maySee(list), inquiry(SavedViews.all(list))),
    addView: ({ payload }) => Effect.andThen(maySee(payload.conditions._tag), operation(SavedViews.add(payload))),
    editView: ({ params, payload }) =>
      Effect.andThen(maySee(payload.conditions._tag), operation(SavedViews.edit(params.id, payload))),
    removeView: ({ params }) => operation(SavedViews.remove(params.id)),
    matches: ({ payload }) =>
      Effect.andThen(
        maySee(payload._tag),
        Effect.map(inquiry(SavedViews.count(payload)), (count) => ({ count })),
      ),
    notes: ({ query }) => inquiry(Notes.list(query)),
    roleNames: () => inquiry(Notes.roles),
    note: ({ params }) => inquiry(Notes.view(params.id)),
    noteVersion: ({ params }) => inquiry(Notes.version(params.id, params.version)),
    addNote: ({ payload }) => operation(Notes.add(payload)),
    editNote: ({ params, payload }) => operation(Notes.edit(params.id, payload)),
    writeNote: ({ params, payload }) => operation(Notes.write(params.id, payload)),
    pinNote: ({ params, payload }) => operation(Notes.pin(params.id, payload.pinned)),
    tickBox: ({ params, payload }) => operation(Notes.tick(params.id, payload)),
    removeNotes: ({ payload: { notes } }) => Several.each(notes, (id) => operation(Notes.remove(id))),
  }),
);

export const CalendarProgramsLive = HttpApiBuilder.group(Api, "calendarPrograms", (handlers) =>
  handlers.handleAll({
    calendar: ({ params }) => Effect.flatMap(address, (ip) => inquiry(OwnCalendar.written(params.token, ip))),
  }),
);
