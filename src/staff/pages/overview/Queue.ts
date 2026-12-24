/** The first page of the staff: what waits, of every kind, with what is due first. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { Button } from "#components/Button";
import { explain, Failure } from "#components/Failure";
import { Filter, FilterChoice, FilterOrder, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Several } from "#components/Several";
import { Moment, Pager } from "#components/Show";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import { Words } from "#components/Words";
import { stepsLeft } from "#domain/Health";
import { TodoId } from "#domain/Ids";
import { TodoStatus } from "#domain/Todos";
import { needsOfHanding, type QueueEntry, QueueOrder, type Reference, Waiting } from "#domain/Workbench";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCounts } from "../../Waiting.ts";
import { ListGroups } from "../customers/Groups.ts";
import { ListAssignees } from "../planning/Assignees.ts";
import { GetFirstSteps } from "./Counts.ts";
import { aboutOf, customerOf, DueText, placeOf, stateOf } from "./Entries.ts";
import { NewRelease } from "./NewRelease.ts";
import { QueueActions } from "./QueueActions.ts";
import { askedOf, refetchInterval, Shelves } from "./Shelves.ts";
import { StaffOnline } from "./StaffOnline.ts";

class ListQueue extends UiHttpApi.QueryService<ListQueue>()("staff/ListQueue", {
  ...queries,
  group: "planning",
  endpoint: "queue",
  refetchInterval,
}) {}
class MoveTodos extends UiHttpApi.CommandService<MoveTodos>()("staff/MoveTodos", {
  ...commands,
  group: "planning",
  endpoint: "moveTodos",
}) {}

/** To-dos that are done, with what they need to be as they were. */
const Finished = Schema.NonEmptyArray(Schema.Struct({ id: TodoId, status: TodoStatus }));
type Finished = typeof Finished.Type;

const Message = UiSchema.TaggedEnum({
  Finished: { todos: Finished },
  Told: { todos: Finished },
  TookBack: { todos: Finished },
  Undone: {},
  Failed: { failure: Failure },
});

/** Says how far to-dos are, which can be different for each. */
const move = (todos: Finished, then: () => typeof Message.Type, statusOf: (todo: Finished[number]) => TodoStatus) =>
  Array.flatMap(TodoStatus.literals, (status) => {
    const those = Array.map(
      Array.filter(todos, (todo) => statusOf(todo) === status),
      Struct.get("id"),
    );
    return Array.isReadonlyArrayEmpty(those)
      ? []
      : [
          MoveTodos.make({ payload: { todos: those, status } }).pipe(
            Command.match({ onSuccess: then, onFailure: (failure) => Message.Failed({ failure }) }),
          ),
        ];
  });

/** An entry as the server knows it. Several invoices in one are given away one by one, where they are listed. */
const referenceOf = ({ id, what }: QueueEntry): Option.Option<Reference> =>
  Waiting.guards.Invoices(what) ? Option.none() : Option.some({ id, kind: what._tag });

export const Queue = Html.component({
  name: "Queue",
  props: Schema.Struct({ route: StaffRoute.subset(["Queue"]) }),
  model: Schema.Struct({
    /** What was done here can be taken back as long as it is told. */
    finished: Schema.Array(Finished),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    queue: {
      query: ListQueue,
      args: ({ props: { route } }) => ({ query: askedOf(Struct.omit(route.search, ["form"])) }),
    },
    colleagues: {
      query: ListAssignees,
      args: ({ props: { route } }) => ({
        query: route.search.kind === undefined ? {} : { kind: route.search.kind },
      }),
    },
    groups: { query: ListGroups, args: ({ reads: { visit } }) => (visit.sees("Customers") ? {} : undefined) },
    counts: { query: GetCounts, args: () => ({}) },
    steps: { query: GetFirstSteps, args: ({ reads: { visit } }) => (visit.sees("FirstSteps") ? {} : undefined) },
  },
})
  .make({
    init: () => ({ finished: [] }),
    update: {
      Finished: ($, { todos }) =>
        $.run(
          ...move(
            todos,
            () => Message.Told({ todos }),
            () => "done",
          ),
        ),
      Told: ($, { todos }) =>
        $.set({ finished: [...$.model.finished, todos] }).send(
          ToastProvider,
          undoable($.reads.words, todos[0].id, $.reads.texts.overview.queue.finished),
        ),
      TookBack: ($, { todos }) =>
        $.set({ finished: Array.filter($.model.finished, (some) => some[0].id !== todos[0].id) }).run(
          ...move(todos, () => Message.Undone(), Struct.get("status")),
        ),
      Undone: ($) => $.set($.model).send(ToastProvider, told($.reads.words.messages.common.undone)),
      Failed: ($, { failure }) => $.set($.model).send(ToastProvider, told(explain(failure, $.reads.words))),
    },
    subscriptions: ({ model: { finished } }) =>
      Array.map(finished, (todos) => undone(todos[0].id, () => Message.TookBack({ todos }))),
    view: (h) => {
      const { reads } = h;
      const { texts, visit, words } = reads;
      const { format, messages } = words;
      const { common, vocabulary } = messages;
      const { overview, planning, titles } = texts;
      const { queue: own } = overview;
      const { todos } = planning;
      const { route } = h.props;
      const { before, form: _, ...filter } = route.search;
      const sorting = QueueOrder.sorting(route.search);

      const left = pipe(
        AsyncResult.value(h.queries.steps),
        Option.map((steps) => stepsLeft(steps).length),
        Option.getOrElse(() => 0),
      );
      const isLate = Option.exists(AsyncResult.value(h.queries.counts), ({ daily }) => daily.isLate);
      const colleagues = Option.getOrElse(AsyncResult.value(h.queries.colleagues), () => []);
      const groups = Option.getOrElse(AsyncResult.value(h.queries.groups), () => []);

      /** Whether they may give it away, and say until when it has to be done. */
      const isTheirs = (entry: QueueEntry) =>
        Option.exists(referenceOf(entry), ({ kind }) => {
          const need = needsOfHanding[kind];
          return need === "any" || visit.may(need);
        });
      const nameOf = (entry: QueueEntry) => placeOf(reads, entry).name;

      return Page(h, {
        props: { title: titles.Queue },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, {
                  props: { label: titles.NewTodo, href: StaffRoute.Todos.href({ search: { edit: "new" } }) },
                }),
              ],
            }),
            NewRelease(h, { props: {} }),
            left > 0 &&
              h.p
                .class("notice")
                .children(
                  texts.health.first.left(format.count(left)),
                  " ",
                  h.a.attr("href", StaffRoute.FirstSteps.href()).children(texts.health.first.go),
                ),
            isLate &&
              h.p
                .class("notice notice-bad")
                .children(
                  texts.logs.daily.late,
                  " ",
                  visit.sees("DailyWork") &&
                    h.a.attr("href", StaffRoute.DailyWork.href()).children(texts.logs.daily.see),
                ),
            Shelves(h, { props: { route } }),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: filter.search }),
              FilterChoice({
                label: todos.assignee,
                name: "assignee",
                value: filter.assignee,
                none: todos.mine,
                options: [
                  { value: "all", label: own.everyone },
                  { value: "nobody", label: todos.nobody },
                  ...Array.map(colleagues, ({ id, name }) => ({ value: id, label: name })),
                ],
              }),
              FilterChoice({
                label: todos.dueOn,
                name: "due",
                value: filter.due,
                options: [
                  { value: "late", label: todos.late },
                  { value: "today", label: own.today },
                  { value: "week", label: own.week },
                ],
              }),
              Array.isReadonlyArrayNonEmpty(groups) &&
                FilterChoice({
                  label: texts.customers.fields.group,
                  name: "groupId",
                  value: filter.groupId,
                  options: Array.map(groups, ({ id, name }) => ({ value: id, label: name })),
                }),
              FilterOrder(sorting, { due: todos.dueOn }),
            ),
            filter.kind === "Invoice" &&
              visit.sees("Invoices") &&
              h.p(
                h.a
                  .attr("href", StaffRoute.Invoices.href({ search: { status: "overdue", group: "customer" } }))
                  .children(own.byCustomer),
              ),
            filter.kind === "Order" &&
              visit.sees("Orders") &&
              h.p(h.a.attr("href", StaffRoute.Orders.href({ search: { status: "pending" } })).children(own.byOrder)),
            filter.kind === "Todo" && h.p(h.a.attr("href", StaffRoute.Todos.href()).children(own.allTodos)),
            Loaded(h, words, h.queries.queue, ({ entries, next }) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  {
                    rows: Array.filter(entries, isTheirs),
                    name: nameOf,
                    actions: (chosen) => {
                      const references = Array.getSomes(Array.map(chosen, referenceOf));
                      const done = Array.flatMap(chosen, ({ id, what }) =>
                        Waiting.guards.Todo(what) ? [{ id: TodoId.make(id), status: what.status }] : [],
                      );
                      return [
                        Array.isReadonlyArrayNonEmpty(references) &&
                          QueueActions(h, { props: { route, chosen: references } }),
                        done.length === chosen.length &&
                          Array.isReadonlyArrayNonEmpty(done) &&
                          Button(h, {
                            label: own.finish,
                            icon: "check",
                            look: "text",
                            onPress: Message.Finished({ todos: done }),
                          }),
                      ];
                    },
                  },
                  List(h, words, {
                    label: titles.Queue,
                    rows: entries,
                    name: nameOf,
                    href: (entry) => placeOf(reads, entry).href,
                    canChoose: isTheirs,
                    sorting,
                    empty: Array.isReadonlyArrayEmpty(Struct.keys(Struct.omit(filter, ["kind", "order"])))
                      ? overview.quiet
                      : common.notFound,
                    first: { name: own.subject },
                    about: (row, entry) => {
                      const about = aboutOf(reads, entry);
                      return [about === "" ? null : row.div.class("small faint").children(about)];
                    },
                    columns: [
                      {
                        name: own.kind,
                        cell: (_row, { what }) =>
                          vocabulary.queueKind[Waiting.guards.Invoices(what) ? "Invoice" : what._tag],
                      },
                      { name: titles.Customer, cell: (_row, entry) => customerOf(reads, entry) },
                      { name: texts.sales.state, cell: (row, entry) => stateOf(row, reads, entry) },
                      { name: todos.assignee, cell: (_row, { assignee }) => assignee?.name ?? null },
                      { name: own.since, cell: (row, { since }) => Moment(row, words, since) },
                      {
                        name: todos.dueOn,
                        by: "due",
                        isNumber: true,
                        cell: (row, { due }) => due && DueText(row, words, due),
                      },
                    ],
                  }),
                ),
                Pager(h, words, before, next ?? undefined, (more) =>
                  StaffRoute.Queue.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
            StaffOnline(h, {}),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListQueue.layer,
      ListAssignees.layer,
      ListGroups.layer,
      GetCounts.layer,
      GetFirstSteps.layer,
      MoveTodos.layer,
    ]),
  );
