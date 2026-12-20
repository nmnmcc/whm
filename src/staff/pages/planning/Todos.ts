/** What the staff have to do. */
import { Array, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import { Filter, FilterChoice } from "#components/Filter";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { TodoId } from "#domain/Ids";
import { type Colleague, TodoInput, TodoStatus } from "#domain/Todos";

import { commands, queries } from "../../Client.ts";
import { DomainLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "planning";

class ListTodos extends UiHttpApi.QueryService<ListTodos>()("staff/ListTodos", {
  ...queries,
  group,
  endpoint: "todos",
}) {}
class ListColleagues extends UiHttpApi.QueryService<ListColleagues>()("staff/ListColleagues", {
  ...queries,
  group,
  endpoint: "colleagues",
}) {}
class AddTodo extends UiHttpApi.CommandService<AddTodo>()("staff/AddTodo", {
  ...commands,
  group,
  endpoint: "addTodo",
}) {}
class EditTodo extends UiHttpApi.CommandService<EditTodo>()("staff/EditTodo", {
  ...commands,
  group,
  endpoint: "editTodo",
}) {}
class RemoveTodo extends UiHttpApi.CommandService<RemoveTodo>()("staff/RemoveTodo", {
  ...commands,
  group,
  endpoint: "removeTodo",
}) {}

const AddForm = Form.make("AddForm", { input: TodoInput, command: AddTodo, args: (payload) => ({ payload }) });
const EditForm = Form.about("EditForm", TodoId, {
  input: TodoInput,
  command: EditTodo,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(TodoInput);
const RemoveButton = Action.make("RemoveButton", TodoId, { command: RemoveTodo, args: (id) => ({ params: { id } }) });

const Message = UiSchema.TaggedEnum({ Saved: {} });
const { Todos: address } = Router.navigable(StaffRoute);

const moods = { new: "warn", pending: "quiet", in_progress: "good", postponed: "quiet", done: "good" } as const;

export const Todos = Html.component({
  name: "Todos",
  props: Schema.Struct({ route: StaffRoute.subset(["Todos"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    todos: {
      query: ListTodos,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["edit"]) }),
    },
    colleagues: { query: ListColleagues, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { todos: own } = texts.planning;
      const { before, edit, ...filter } = h.props.route.search;

      const inputs = (
        fields: Fields.Fields<typeof Message.Type, typeof TodoInput.Encoded>,
        colleagues: ReadonlyArray<typeof Colleague.Type>,
      ) =>
        fields.form(
          fields.text(fields.cell("title"), { label: own.what }),
          fields.area(fields.cell("text"), { label: own.details, rows: 4 }),
          fields.optionalDay(fields.cell("dueOn"), { label: own.dueOn }),
          fields.optionalSelect(fields.cell("assigneeId"), {
            label: own.assignee,
            none: own.nobody,
            options: Array.map(colleagues, ({ id, name }) => ({ value: id, label: name })),
          }),
          fields.select(fields.cell("status"), {
            label: own.status,
            options: Array.map(TodoStatus.literals, (value) => ({ value, label: own.names[value] })),
          }),
          fields.finish(common.save, StaffRoute.Todos.href()),
        );

      return Page(h, {
        props: { title: texts.titles.Todos },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: StaffRoute.Todos.href({ search: { ...filter, edit: "new" } }),
            }),
            h.p(own.intro),
            Filter(
              h,
              words,
              StaffRoute.Todos.href(),
              FilterChoice(h, words, {
                label: own.status,
                name: "status",
                value: filter.status,
                none: own.open,
                options: Array.map(TodoStatus.literals, (value) => ({ value, label: own.names[value] })),
              }),
              FilterChoice(h, words, {
                label: own.whose,
                name: "whose",
                value: filter.whose,
                options: [{ value: "mine", label: own.mine }],
              }),
            ),
            Loaded(
              h,
              words,
              AsyncResult.all({ colleagues: h.queries.colleagues, todos: h.queries.todos }),
              ({ colleagues, todos }) =>
                h.div.class("stack").children(
                  Editing(h, edit, todos.entries, {
                    adding: {
                      title: own.add,
                      form: () =>
                        AddForm(h, {
                          props: {
                            subject: null,
                            initial: { title: "", text: "", dueOn: null, assigneeId: null, status: "new" },
                          },
                          onEmit: { Sent: () => Message.Saved() },
                          view: (form) => inputs(Fields.of(h, words, form), colleagues),
                        }),
                    },
                    changing: {
                      title: own.edit,
                      form: (todo) =>
                        EditForm(h, {
                          props: { subject: todo.id, initial: filled(todo) },
                          onEmit: { Sent: () => Message.Saved() },
                          view: (form) =>
                            // Somebody who cannot sign in any more may still have it.
                            inputs(
                              Fields.of(h, words, form),
                              Array.dedupeWith(
                                [...colleagues, ...Array.fromNullishOr(todo.assignee)],
                                (one, other) => one.id === other.id,
                              ),
                            ),
                        }),
                    },
                  }),
                  Table(h, words, {
                    rows: todos.entries,
                    key: ({ id }) => id,
                    empty: own.none,
                    columns: [
                      {
                        name: own.what,
                        cell: ({ domain, id, text, title }) =>
                          h.div(
                            h.a
                              .attr("href", StaffRoute.Todos.href({ search: { ...filter, edit: id } }))
                              .children(title),
                            text !== "" && h.div.class("written small").children(text),
                            domain !== null && h.div.class("small").children(DomainLink(h, words, visit, domain)),
                          ),
                      },
                      {
                        name: own.dueOn,
                        cell: ({ dueOn, status }) =>
                          dueOn !== null &&
                          h.div(
                            format.day(dueOn),
                            dueOn < words.today && status !== "done" && " ",
                            dueOn < words.today && status !== "done" && Badge(h, "bad", own.late),
                          ),
                      },
                      { name: own.assignee, cell: ({ assignee }) => assignee?.name ?? own.nobody },
                      { name: own.status, cell: ({ status }) => Badge(h, moods[status], own.names[status]) },
                      {
                        name: null,
                        cell: ({ id, title }) =>
                          RemoveButton(h, {
                            key: id,
                            props: {
                              subject: id,
                              label: common.remove,
                              look: "plain",
                              doubt: { question: own.question(title), consequence: own.consequence },
                            },
                          }),
                      },
                    ],
                  }),
                  Pager(h, words, before, nextOf(todos), (more) =>
                    StaffRoute.Todos.href({ search: { ...filter, ...more } }),
                  ),
                ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTodos.layer, ListColleagues.layer, AddTodo.layer, EditTodo.layer, RemoveTodo.layer]));
