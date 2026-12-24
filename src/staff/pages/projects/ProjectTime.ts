/** The time that was worked on a project: by whom, on which task, from when until when, and whether it was billed. */
import { Array, DateTime, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Opening } from "#components/Opening";
import { Status, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProjectId, TimeEntryId } from "#domain/Ids";
import { minutesBetween, type ProjectView, type TimeEntryView, TimeInput } from "#domain/Projects";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetProject, ProjectPage } from "./Frame.ts";
import { ListWorkers, workersIn } from "./Queries.ts";

const of = { ...commands, group: "projects" } as const;

class EnterTime extends UiHttpApi.CommandService<EnterTime>()("staff/EnterTime", { ...of, endpoint: "enterTime" }) {}
class EditTime extends UiHttpApi.CommandService<EditTime>()("staff/EditTime", { ...of, endpoint: "editTime" }) {}
class RemoveTime extends UiHttpApi.CommandService<RemoveTime>()("staff/RemoveTime", {
  ...of,
  endpoint: "removeTime",
}) {}

const Of = Schema.Struct({ id: ProjectId, entryId: TimeEntryId });

const EnterForm = Form.about("EnterTimeForm", ProjectId, {
  input: TimeInput,
  command: EnterTime,
  args: (payload, id) => ({ params: { id }, payload }),
});
const EditForm = Form.about("EditTimeForm", Of, {
  input: TimeInput,
  command: EditTime,
  args: (payload, params) => ({ params, payload }),
});
const RemoveButton = Action.make("RemoveTimeButton", Of, { command: RemoveTime, args: (params) => ({ params }) });

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { ProjectTime: address } = Router.navigable(StaffRoute);

/** Time that has ended. Only that can be changed. */
const isEnded = (entry: TimeEntryView): entry is TimeEntryView & { readonly endedAt: DateTime.Utc } =>
  entry.endedAt !== null;

export const ProjectTime = Html.component({
  name: "ProjectTime",
  props: Schema.Struct({ route: StaffRoute.subset(["ProjectTime"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    project: { query: GetProject, args: ({ props: { route } }) => ({ params: route.params }) },
    workers: { query: ListWorkers, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { project: shown } = common;
      const { time: own } = texts.projects;
      const { params, search } = h.props.route;
      const { edit: editing } = search;
      const { id } = params;
      const workers = Option.getOrElse(AsyncResult.value(h.queries.workers), Array.empty);
      const back = StaffRoute.ProjectTime.href({ params });
      const me = visit.session?.id;
      const mayChange = (entry: TimeEntryView) =>
        entry.billableId === null && (entry.admin?.id === me || visit.may("projects.edit"));
      const inputs = (tasks: ProjectView["tasks"]) => (form: Fields.Parts<typeof TimeInput.Encoded>) => {
        const fields = Fields.of(h, words, form);
        return fields.form(
          // Who may only enter their own time has nobody to choose.
          visit.may("projects.edit") &&
            fields.select(fields.cell("adminId"), { label: own.who, options: workersIn(workers, visit.session) }),
          fields.optionalSelect(fields.cell("taskId"), {
            label: shown.task,
            none: own.noTask,
            options: Array.map(tasks, (task) => ({ value: task.id, label: task.title })),
          }),
          h.div
            .class("columns")
            .children(
              fields.moment(fields.cell("startedAt"), { label: shown.began }),
              fields.moment(fields.cell("endedAt"), { label: own.ended }),
            ),
          fields.finish(common.save, back),
        );
      };

      const formOf = ({ tasks, time }: ProjectView) => {
        const entry = Option.getOrUndefined(Array.findFirst(time, (each) => each.id === editing));
        if (editing === "new" && me !== undefined) {
          const { openedAt } = words;
          return EnterForm(h, {
            props: {
              subject: id,
              initial: {
                adminId: me,
                taskId: null,
                startedAt: DateTime.subtract(openedAt, { hours: 1 }),
                endedAt: openedAt,
              },
            },
            onEmit: { Sent: () => Message.Saved() },
            view: inputs(tasks),
          });
        }
        if (entry !== undefined && isEnded(entry) && entry.admin !== null) {
          return EditForm(h, {
            props: {
              subject: { id, entryId: entry.id },
              initial: {
                adminId: entry.admin.id,
                taskId: entry.taskId,
                startedAt: entry.startedAt,
                endedAt: entry.endedAt,
              },
            },
            onEmit: { Sent: () => Message.Saved() },
            view: inputs(tasks),
          });
        }
        return null;
      };

      return ProjectPage(h, h.reads, h.queries.project, "ProjectTime", (project) => {
        const { tasks, time } = project;
        const taskOf = (entry: TimeEntryView) =>
          Option.getOrNull(Array.findFirst(tasks, (task) => task.id === entry.taskId));
        const isThere = Array.some(time, (entry) => entry.id === editing && isEnded(entry));
        return h.div(
          Table(h, words, {
            rows: time,
            key: (each) => each.id,
            empty: { text: own.empty, add: null },
            columns: [
              {
                name: own.who,
                cell: (each) =>
                  h.div(
                    each.admin?.name ?? own.former,
                    h.div.class("faint small").children(taskOf(each)?.title ?? own.noTask),
                  ),
              },
              { name: shown.began, cell: ({ startedAt }) => Moment(h, words, startedAt) },
              {
                name: shown.duration,
                isNumber: true,
                cell: (each) =>
                  isEnded(each)
                    ? format.worked(minutesBetween(each.startedAt, each.endedAt))
                    : Status(h, "warn", own.running),
              },
              {
                name: null,
                cell: (each) =>
                  each.billableId !== null
                    ? visit.sees("Billable")
                      ? h.a
                          .attr("href", StaffRoute.Billable.href({ params: { id: each.billableId } }))
                          .children(own.billed)
                      : h.span.class("faint").children(own.billed)
                    : isEnded(each) &&
                      mayChange(each) &&
                      h.div.class("row").children(
                        Opening(h, {
                          key: `edit-${each.id}`,
                          props: {
                            label: common.edit,
                            look: "text",
                            href: StaffRoute.ProjectTime.href({ params, search: { edit: each.id } }),
                          },
                        }),
                        RemoveButton(h, {
                          key: each.id,
                          props: {
                            subject: { id, entryId: each.id },
                            label: common.remove,
                            look: "text",
                            doubt: { question: own.removeQuestion, consequence: own.removeConsequence },
                          },
                        }),
                      ),
              },
            ],
          }),
          Front(h, {
            props: { name: "edit", title: editing === "new" ? own.enter : isThere ? own.edit : null },
            slots: { form: h.div.key(editing ?? "none").children(formOf(project)) },
          }),
        );
      });
    },
  })
  .pipe(Component.provide([GetProject.layer, ListWorkers.layer, EnterTime.layer, EditTime.layer, RemoveTime.layer]));
