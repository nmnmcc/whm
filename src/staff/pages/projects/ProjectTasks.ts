/** The tasks of a project in their order: who does them until when, how long was worked on them, and which are done. */
import { Array, Option, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { worked } from "#components/Projects";
import { Part } from "#components/Record";
import { Status, Day } from "#components/Show";
import { TaskBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProjectId, ProjectTaskId } from "#domain/Ids";
import { ProjectView, stateOfTask, TaskInput, type TaskView } from "#domain/Projects";
import { Colleague } from "#domain/Support";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { workersIn } from "./Queries.ts";

const of = { ...commands, group: "projects" } as const;

class AddTask extends UiHttpApi.CommandService<AddTask>()("staff/AddTask", { ...of, endpoint: "addTask" }) {}
class EditTask extends UiHttpApi.CommandService<EditTask>()("staff/EditTask", { ...of, endpoint: "editTask" }) {}
class TickTask extends UiHttpApi.CommandService<TickTask>()("staff/TickTask", { ...of, endpoint: "tick" }) {}
class RemoveTask extends UiHttpApi.CommandService<RemoveTask>()("staff/RemoveTask", {
  ...of,
  endpoint: "removeTask",
}) {}
class ArrangeTasks extends UiHttpApi.CommandService<ArrangeTasks>()("staff/ArrangeTasks", {
  ...of,
  endpoint: "arrange",
}) {}
export class StartTimer extends UiHttpApi.CommandService<StartTimer>()("staff/StartTimer", {
  ...of,
  endpoint: "start",
}) {}

const Of = Schema.Struct({ id: ProjectId, taskId: ProjectTaskId });

const AddForm = Form.about("AddTaskForm", ProjectId, {
  input: TaskInput,
  command: AddTask,
  args: (payload, id) => ({ params: { id }, payload }),
});
const EditForm = Form.about("EditTaskForm", Of, {
  input: TaskInput,
  command: EditTask,
  args: (payload, params) => ({ params, payload }),
});

const TickButton = Action.make("TickButton", Schema.Struct({ ...Of.fields, isDone: Schema.Boolean }), {
  command: TickTask,
  args: ({ isDone, ...params }) => ({ params, payload: { isDone } }),
});
const StartButton = Action.make("StartButton", Of, {
  command: StartTimer,
  args: ({ id, taskId }) => ({ params: { id }, payload: { taskId } }),
});

/** A task, and the orders in which the tasks would stand if it moved by one. */
const Moving = Schema.Struct({
  ...Of.fields,
  up: Schema.Array(ProjectTaskId),
  down: Schema.Array(ProjectTaskId),
});
type Moving = typeof Moving.Type;

const arranging = (order: (subject: Moving) => ReadonlyArray<ProjectTaskId>) =>
  More.doing({
    command: ArrangeTasks,
    args: (subject: Moving) => ({ params: { id: subject.id }, payload: { tasks: order(subject) } }),
  });

const TaskMenu = More.make("TaskMenu", Moving, {
  up: arranging(({ up }) => up),
  down: arranging(({ down }) => down),
  remove: More.doing({ command: RemoveTask, args: ({ id, taskId }: Moving) => ({ params: { id, taskId } }) }),
});

/** The order of the tasks once the one at an index has swapped places with its neighbour. */
const swapped = (tasks: ReadonlyArray<TaskView>, index: number, by: -1 | 1): ReadonlyArray<ProjectTaskId> => {
  const ids = Array.map(tasks, (task) => task.id);
  return Option.match(Option.all([Array.get(ids, index), Array.get(ids, index + by)]), {
    onNone: () => ids,
    onSome: ([self, other]) => Array.map(ids, (each, at) => (at === index ? other : at === index + by ? self : each)),
  });
};

const filled = Form.filled(TaskInput);

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Project: address } = Router.navigable(StaffRoute);

export const ProjectTasks = Html.component({
  name: "ProjectTasks",
  props: Schema.Struct({
    project: ProjectView,
    /** The task that is added or changed. */
    edit: Schema.UndefinedOr(Schema.String),
    workers: Schema.Array(Colleague),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push({ params: { id: $.props.project.id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { project: shown } = common;
      const { tasks: own } = texts.projects;
      const { project, workers } = h.props;
      const { id, tasks, time } = project;
      const params = { id };
      const running = Array.findFirst(time, (entry) => entry.endedAt === null && entry.admin?.id === visit.session?.id);
      const back = StaffRoute.Project.href({ params });

      const inputs = (form: Fields.Parts<typeof TaskInput.Encoded>) => {
        const fields = Fields.of(h, words, form);
        const holder = fields.cell("assigneeId");
        return fields.form(
          fields.text(fields.cell("title"), { label: own.title }),
          fields.optionalSelect(holder, {
            label: own.assignee,
            none: own.nobody,
            options: [
              ...(project.asksCustomer ? [{ value: "customer" as const, label: texts.projects.project.customer }] : []),
              ...workersIn(workers, visit.session),
            ],
          }),
          fields.optionalDay(fields.cell("dueOn"), { label: shown.dueOn }),
          holder.value === "customer" &&
            fields.lines(fields.cell("checklist"), { label: shown.checklist, hint: own.checklistHint, rows: 4 }),
          fields.finish(common.save, back),
        );
      };

      return Part(
        h,
        {
          title: words.messages.vocabulary.projectPart.tasks,
          more: Opening(h, {
            props: {
              label: own.add,
              icon: "add",
              look: "text",
              href: StaffRoute.Project.href({ params, search: { edit: "new" } }),
            },
          }),
        },
        Table(h, words, {
          rows: tasks,
          key: (task) => task.id,
          empty: { text: own.empty, add: null },
          columns: [
            {
              name: own.title,
              cell: (task) =>
                h.div(
                  h.a.attr("href", StaffRoute.Project.href({ params, search: { edit: task.id } })).children(task.title),
                  h.div
                    .class("row faint small")
                    .children(
                      TaskBadge(h, words, stateOfTask(task)),
                      task.isForCustomer ? texts.projects.project.customer : (task.assignee?.name ?? own.nobody),
                      task.dueOn !== null && Day(h, words, task.dueOn),
                      Option.exists(running, (entry) => entry.taskId === task.id) && Status(h, "warn", own.running),
                    ),
                ),
            },
            {
              name: shown.duration,
              isNumber: true,
              cell: ({ minutes }) => minutes > 0 && worked(words, minutes),
            },
            {
              name: null,
              cell: (task) =>
                h.div.class("row").children(
                  TickButton(h, {
                    key: `${task.id}-${task.doneAt === null}`,
                    props: {
                      subject: { id, taskId: task.id, isDone: task.doneAt === null },
                      label: task.doneAt === null ? own.tick : own.reopen,
                      look: "text",
                    },
                  }),
                  task.doneAt === null &&
                    Option.isNone(running) &&
                    StartButton(h, {
                      key: task.id,
                      props: { subject: { id, taskId: task.id }, label: own.start, look: "text" },
                    }),
                ),
            },
            {
              name: null,
              cell: (task) => {
                const index = Array.findFirstIndex(tasks, (each) => each.id === task.id).pipe(
                  Option.getOrElse(() => 0),
                );
                return TaskMenu(h, {
                  key: task.id,
                  props: {
                    label: task.title,
                    subject: {
                      id,
                      taskId: task.id,
                      up: swapped(tasks, index, -1),
                      down: swapped(tasks, index, 1),
                    },
                    entries: [
                      index > 0 && { name: "up", label: common.moveUp, icon: "up" },
                      index < tasks.length - 1 && { name: "down", label: common.moveDown, icon: "down" },
                      {
                        name: "remove",
                        label: common.remove,
                        icon: "delete",
                        isBad: true,
                        doubt: { question: own.removeQuestion(task.title), consequence: own.removeConsequence },
                      },
                    ],
                  },
                });
              },
            },
          ],
        }),
        Editing(h, h.props.edit, tasks, {
          adding: {
            title: own.add,
            form: () =>
              AddForm(h, {
                props: {
                  subject: id,
                  initial: { title: "", assigneeId: visit.session?.id ?? null, dueOn: null, checklist: [] },
                },
                onEmit: { Sent: () => Message.Saved() },
                view: inputs,
              }),
          },
          changing: {
            title: own.edit,
            form: (task) =>
              EditForm(h, {
                props: {
                  subject: { id, taskId: task.id },
                  initial: filled({
                    ...Struct.pick(task, ["title", "dueOn", "checklist"]),
                    assigneeId: task.isForCustomer ? "customer" : (task.assignee?.id ?? null),
                  }),
                },
                onEmit: { Sent: () => Message.Saved() },
                view: inputs,
              }),
          },
        }),
      );
    },
  })
  .pipe(
    Component.provide([
      AddTask.layer,
      EditTask.layer,
      TickTask.layer,
      RemoveTask.layer,
      ArrangeTasks.layer,
      StartTimer.layer,
    ]),
  );
