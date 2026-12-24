/**
 * The tasks of a project in their order: which are done, who does them until when, and how long was worked on them. The
 * timer of the reader starts and stops in the line of what they work on.
 */
import { Array, Option, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import * as More from "#components/More";
import { Day } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { ProjectId, ProjectTaskId } from "#domain/Ids";
import { ProjectView, stateOfTask, TaskInput, type TaskView, workedIn } from "#domain/Projects";
import { Colleague } from "#domain/Support";

import { commands } from "../../Client.ts";
import { Clock } from "../../Clock.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { workersIn } from "./Queries.ts";
import { Others, taskControls, TaskName, TaskOf, TimerButton } from "./TaskControls.ts";

const of = { ...commands, group: "projects" } as const;

class AddTask extends UiHttpApi.CommandService<AddTask>()("staff/AddTask", { ...of, endpoint: "addTask" }) {}
class EditTask extends UiHttpApi.CommandService<EditTask>()("staff/EditTask", { ...of, endpoint: "editTask" }) {}
class RemoveTask extends UiHttpApi.CommandService<RemoveTask>()("staff/RemoveTask", {
  ...of,
  endpoint: "removeTask",
}) {}
class ArrangeTasks extends UiHttpApi.CommandService<ArrangeTasks>()("staff/ArrangeTasks", {
  ...of,
  endpoint: "arrange",
}) {}

const AddForm = Form.about("AddTaskForm", ProjectId, {
  input: TaskInput,
  command: AddTask,
  args: (payload, id) => ({ params: { id }, payload }),
});
const EditForm = Form.about("EditTaskForm", TaskOf, {
  input: TaskInput,
  command: EditTask,
  args: (payload, params) => ({ params, payload }),
});

/** A task, and the orders in which the tasks would stand if it moved by one. */
const Moving = Schema.Struct({
  ...TaskOf.fields,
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

/** A line of the table: a task, or the time that was worked on none. */
interface Row {
  readonly key: string;
  readonly task: TaskView | null;
  readonly time: ProjectView["time"];
}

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
  reads: { words: Words, texts: Texts, visit: Visit, clock: Clock },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push({ params: { id: $.props.project.id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { clock, texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { common } = messages;
      const { project: shown } = common;
      const { tasks: own } = texts.projects;
      const { project, workers } = h.props;
      const { id, tasks, time } = project;
      const params = { id };
      const back = StaffRoute.Project.href({ params });
      const loose = Array.filter(time, ({ taskId }) => taskId === null);
      const rows: ReadonlyArray<Row> = [
        ...Array.map(tasks, (task) => ({
          key: task.id,
          task,
          time: Array.filter(time, ({ taskId }) => taskId === task.id),
        })),
        ...(Array.isReadonlyArrayEmpty(loose) ? [] : [{ key: "none", task: null, time: loose }]),
      ];

      const timersOf = ({ time: entries }: Row) =>
        Array.flatMap(entries, ({ admin, span }) =>
          span._tag === "Running" ? [{ admin, startedAt: span.startedAt }] : [],
        );

      const menuOf = (task: TaskView) => {
        const index = Option.getOrElse(
          Array.findFirstIndex(tasks, (each) => each.id === task.id),
          () => 0,
        );
        return TaskMenu(h, {
          key: task.id,
          props: {
            label: task.title,
            subject: { id, taskId: task.id, up: swapped(tasks, index, -1), down: swapped(tasks, index, 1) },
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
      };

      const inputs = (form: Fields.Parts<typeof TaskInput.Encoded>) => {
        const fields = Fields.of(h, words, form);
        const holder = fields.cell("assigneeId");
        return fields.form(
          fields.text(fields.cell("title"), { label: own.title }),
          fields.optionalSelect(holder, {
            label: own.assignee,
            none: own.nobody,
            options: [
              ...(Array.contains(project.shown ?? [], "tasks")
                ? [{ value: "customer" as const, label: texts.projects.project.customer }]
                : []),
              ...workersIn(workers, visit.session),
            ],
          }),
          fields.optionalDay(fields.cell("dueOn"), { label: shown.dueOn }),
          holder.value === "customer" &&
            fields.lines(fields.cell("checklist"), { label: shown.checklist, hint: own.checklistHint, rows: 4 }),
          fields.finish(common.save, back),
        );
      };

      return h.div(
        Table(h, words, {
          rows,
          key: ({ key }) => key,
          empty: { text: own.empty, add: null },
          columns: [
            {
              name: own.title,
              cell: ({ task }) =>
                task === null
                  ? h.span.class("faint").children(texts.projects.time.noTask)
                  : TaskName(
                      h,
                      { texts, words },
                      { subject: { id, taskId: task.id }, title: task.title, isDone: task.doneAt !== null },
                    ),
            },
            {
              name: own.assignee,
              cell: ({ task }) =>
                task !== null &&
                (task.isForCustomer
                  ? h.div(
                      texts.projects.project.customer,
                      h.div.class("faint small").children(messages.vocabulary.taskState[stateOfTask(task)]),
                    )
                  : (task.assignee?.name ?? own.nobody)),
            },
            {
              name: shown.dueOn,
              cell: ({ task }) => {
                const dueOn = task?.dueOn ?? null;
                return (
                  dueOn !== null &&
                  h.span.class(task?.doneAt !== null ? "faint" : dueOn < today && "late").children(Day(h, words, dueOn))
                );
              },
            },
            {
              name: shown.duration,
              isNumber: true,
              cell: (row) =>
                h.div(
                  format.worked(workedIn(row.time, Amount.zero, clock.now).minutes),
                  Others(h, { texts, words }, visit.session, timersOf(row)),
                ),
            },
            {
              name: own.timer,
              cell: (row) =>
                TimerButton(h, texts, visit.session, {
                  subject: { id, taskId: row.task?.id ?? null },
                  timers: timersOf(row),
                  isOpen: row.task === null || (row.task.doneAt === null && !row.task.isForCustomer),
                }),
            },
            {
              name: null,
              cell: ({ task }) => task !== null && menuOf(task),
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
  .pipe(Component.provide([AddTask.layer, EditTask.layer, ...taskControls, RemoveTask.layer, ArrangeTasks.layer]));
