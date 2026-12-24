/** One thing that the staff have to do: until when, by whom, about what, of what it consists, and what was done with it. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Log } from "#components/Log";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Around } from "#components/Place";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import * as Toggle from "#components/Toggle";
import { Words } from "#components/Words";
import { daysUntil } from "#domain/CalendarDate";
import { TodoId, TodoStepId } from "#domain/Ids";
import { TodoInput, type TodoView } from "#domain/Todos";
import { activityText } from "#localization/ActivityText";

import { commands, queries } from "../../Client.ts";
import { leaving } from "../../Going.ts";
import { HitLink, relatedOf } from "../../Hits.ts";
import { recordQueries } from "../../RecordField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListAssignees } from "./Assignees.ts";
import { progressOf, SettleTodos } from "./Finishing.ts";
import { TodoForm } from "./TodoForm.ts";

const group = "planning";

class GetTodo extends UiHttpApi.QueryService<GetTodo>()("staff/GetTodo", { ...queries, group, endpoint: "todo" }) {}
class TodoLog extends UiHttpApi.QueryService<TodoLog>()("staff/TodoLog", { ...queries, group, endpoint: "todoLog" }) {}
class EditTodo extends UiHttpApi.CommandService<EditTodo>()("staff/EditTodo", {
  ...commands,
  group,
  endpoint: "editTodo",
}) {}
class SettleStep extends UiHttpApi.CommandService<SettleStep>()("staff/SettleStep", {
  ...commands,
  group,
  endpoint: "settleStep",
}) {}
class RemoveTodo extends UiHttpApi.CommandService<RemoveTodo>()("staff/RemoveTodo", {
  ...commands,
  group,
  endpoint: "removeTodo",
}) {}

const SettleButton = Action.make("SettleButton", Schema.Struct({ id: TodoId, isDone: Schema.Boolean }), {
  command: SettleTodos,
  args: ({ id, isDone }) => ({ payload: { isDone, todos: [id] } }),
});
const StepTick = Toggle.make("StepTick", Schema.Struct({ id: TodoId, stepId: TodoStepId }), (params, isDone) =>
  SettleStep.make({ params, payload: { isDone } }),
);
const EditForm = Form.about("EditForm", TodoId, {
  input: TodoInput,
  command: EditTodo,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(TodoInput);
const Entries = More.make("TodoEntries", TodoId, {
  remove: More.doing({ command: RemoveTodo, args: (id: TodoId) => ({ params: { id } }) }),
});

const Message = UiSchema.TaggedEnum({ Saved: {}, Removed: {} });
const { Todo: address, Todos: list } = Router.navigable(StaffRoute);

export const Todo = Html.component({
  name: "Todo",
  props: Schema.Struct({ route: StaffRoute.subset(["Todo"]) }),
  model: Schema.Null,
  message: Message,
  reads: { around: Around, words: Words, texts: Texts },
  queries: {
    todo: { query: GetTodo, args: ({ props: { route } }) => ({ params: route.params }) },
    log: {
      query: TodoLog,
      args: ({ props: { route } }) => ({
        params: route.params,
        query: route.search.log === undefined ? {} : { before: route.search.log },
      }),
    },
    colleagues: {
      query: ListAssignees,
      args: ({ props: { route } }) => (route.search.form === undefined ? undefined : { query: {} }),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Removed: ($) => $.run(leaving($.reads.around, list())),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages, today } = words;
      const { common, vocabulary } = messages;
      const { planning, titles } = texts;
      const { todos: own } = planning;
      const { params, search } = h.props.route;
      const back = StaffRoute.Todo.href({ params });
      const edit = StaffRoute.Todo.href({ params, search: { form: "edit" } });

      const figures = ({ about, assignee, createdAt, doneAt, dueOn, steps }: TodoView) => {
        const isLate = doneAt === null && dueOn !== null && dueOn < today;
        return Figures(h, [
          [own.dueOn, dueOn === null ? null : Day(h, words, dueOn)],
          [
            own.late,
            isLate
              ? h.span.class("late").children(texts.billing.invoices.days(format.count(daysUntil(dueOn, today))))
              : null,
          ],
          [own.assignee, assignee?.name ?? own.nobody],
          [own.about, about === null ? null : HitLink(h, words, about)],
          [own.steps, Array.isReadonlyArrayEmpty(steps) ? null : progressOf(words, steps)],
          [own.created, Day(h, words, format.dayOf(createdAt))],
        ]);
      };

      const stepsOf = ({ id, steps }: TodoView) =>
        Part(
          h,
          {
            title: own.steps,
            more: h.a.attr("href", edit).children(own.addStep),
          },
          Table(h, words, {
            rows: steps,
            key: (step) => step.id,
            empty: { add: null },
            columns: [
              {
                name: own.step,
                cell: (step) =>
                  h.div.class("with-box").children(
                    StepTick(h, {
                      key: step.id,
                      props: {
                        subject: { id, stepId: step.id },
                        id: step.id,
                        isOn: step.doneAt !== null,
                        isOff: false,
                        label: own.tick(step.title),
                        isBox: true,
                        told: { on: texts.overview.queue.finished, off: common.saved },
                      },
                    }),
                    step.title,
                  ),
              },
              {
                name: own.done,
                isNumber: true,
                cell: ({ doneAt }) => doneAt !== null && Moment(h, words, doneAt),
              },
            ],
          }),
        );

      const log = Part(
        h,
        { title: titles.Activities },
        Loaded(h, words, h.queries.log, (found) =>
          h.div.class("stack").children(
            Log(
              h,
              Array.map(found.entries, ({ activity, actor, createdAt, id, name }) => ({
                key: id,
                when: format.instant(createdAt),
                who: name ?? vocabulary.actorKind[actor],
                what: activityText(words, activity),
              })),
            ),
            Pager(h, words, search.log, nextOf(found), (more) =>
              StaffRoute.Todo.href({ params, search: more.before === undefined ? {} : { log: more.before } }),
            ),
          ),
        ),
      );

      return LoadedPage(h, words, h.queries.todo, (todo) => {
        const { about, assignee, doneAt, id, isLeft, steps, text, title } = todo;
        const isDone = doneAt !== null;
        return Page(h, {
          props: { title },
          view: (page) =>
            h.div.class("as-is").children(
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  about: isDone ? own.done : own.open,
                  actions: [
                    SettleButton(h, {
                      key: `${isDone}`,
                      props: {
                        subject: { id, isDone: !isDone },
                        label: isDone ? own.reopen : texts.overview.queue.finish,
                        look: isDone ? "side" : "main",
                      },
                    }),
                    Opening(h, { key: "edit", props: { label: common.edit, href: edit } }),
                    Entries(h, {
                      props: {
                        subject: id,
                        entries: [
                          {
                            name: "remove",
                            label: common.remove,
                            icon: "delete",
                            isBad: true,
                            doubt: { question: own.question(title), consequence: own.consequence },
                          },
                        ],
                      },
                      onEmit: { Done: () => Message.Removed() },
                    }),
                  ],
                  figures: figures(todo),
                  aside: [log],
                },
                text !== "" && Part(h, { title: own.details }, h.p.class("written").children(text)),
                stepsOf(todo),
              ),
              Front(h, {
                props: { name: "form", title: search.form === undefined ? null : own.edit },
                slots: {
                  form:
                    search.form === undefined
                      ? null
                      : Loaded(h, words, h.queries.colleagues, (colleagues) =>
                          EditForm(h, {
                            props: {
                              subject: id,
                              initial: filled({
                                ...todo,
                                assigneeId: assignee?.id ?? null,
                                about: about === null ? null : relatedOf(about),
                                steps: Array.map(steps, (step) => ({ id: step.id, title: step.title })),
                              }),
                            },
                            onEmit: { Sent: () => Message.Saved() },
                            view: (form) =>
                              TodoForm(h, h.reads, form, {
                                back,
                                isLeft,
                                // Somebody who cannot sign in any more may still have it.
                                colleagues: Array.dedupeWith(
                                  [...colleagues, ...Array.fromNullishOr(assignee)],
                                  (one, other) => one.id === other.id,
                                ),
                              }),
                          }),
                        ),
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetTodo.layer,
      TodoLog.layer,
      ListAssignees.layer,
      EditTodo.layer,
      SettleStep.layer,
      SettleTodos.layer,
      RemoveTodo.layer,
      recordQueries,
    ]),
  );
