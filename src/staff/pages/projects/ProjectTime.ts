/** The time that was worked on a project: by whom, on which task, from when until when, and whether it was billed. */
import { Array, DateTime, Option, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Opening } from "#components/Opening";
import { worked } from "#components/Projects";
import { Part } from "#components/Record";
import { Status, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProjectId, TimeEntryId } from "#domain/Ids";
import { minutesBetween, ProjectView, type TimeEntryView, TimeInput } from "#domain/Projects";
import { Colleague } from "#domain/Support";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { workersIn } from "./Queries.ts";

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

const { Project: address } = Router.navigable(StaffRoute);

/** Time that has ended. Only that can be billed and changed. */
export const isEnded = (entry: TimeEntryView): entry is TimeEntryView & { readonly endedAt: DateTime.Utc } =>
  entry.endedAt !== null;

export const minutesOf = (entries: ReadonlyArray<TimeEntryView>): number =>
  Array.reduce(
    Array.filter(entries, isEnded),
    0,
    (sum, { endedAt, startedAt }) => sum + minutesBetween(startedAt, endedAt),
  );

export const ProjectTime = Html.component({
  name: "ProjectTime",
  props: Schema.Struct({
    project: ProjectView,
    /** The time that is entered or changed. */
    time: Schema.UndefinedOr(Schema.String),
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
      const { time: own } = texts.projects;
      const { project, workers } = h.props;
      const { id, tasks, time } = project;
      const params = { id };
      const back = StaffRoute.Project.href({ params });
      const me = visit.session?.id;
      const mayChange = (entry: TimeEntryView) =>
        entry.billableId === null && (entry.admin?.id === me || visit.may("projects.edit"));
      const taskOf = (entry: TimeEntryView) =>
        Option.getOrNull(Array.findFirst(tasks, (task) => task.id === entry.taskId));
      const editing = h.props.time;
      const entry = Option.getOrUndefined(Array.findFirst(time, (each) => each.id === editing && isEnded(each)));
      // Where a price is agreed on for all of it, or nothing, no time is billed.
      const unbilled =
        project.costs.terms._tag === "Hours"
          ? Array.filter(time, (each) => isEnded(each) && each.billableId === null)
          : [];

      const inputs = (form: Fields.Parts<typeof TimeInput.Encoded>) => {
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

      const form = () => {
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
            view: inputs,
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
            view: inputs,
          });
        }
        return null;
      };

      return Part(
        h,
        {
          title: words.messages.vocabulary.projectPart.time,
          more: h.div.class("row").children(
            project.billing !== null &&
              Array.isReadonlyArrayNonEmpty(unbilled) &&
              Opening(h, {
                key: "bill",
                props: {
                  label: own.bill,
                  icon: "file",
                  look: "text",
                  href: StaffRoute.Project.href({ params, search: { form: "bill" } }),
                  needs: "projects.bill",
                },
              }),
            Opening(h, {
              key: "enter",
              props: {
                label: own.enter,
                icon: "schedule",
                look: "text",
                href: StaffRoute.Project.href({ params, search: { time: "new" } }),
              },
            }),
          ),
        },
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
                  ? worked(words, minutesBetween(each.startedAt, each.endedAt))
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
                          href: StaffRoute.Project.href({ params, search: { time: each.id } }),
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
        Array.isReadonlyArrayNonEmpty(time) &&
          h.p
            .class("row-apart")
            .children(
              h.span(shown.altogether, " ", h.strong(worked(words, minutesOf(time)))),
              Array.isReadonlyArrayNonEmpty(unbilled) &&
                h.span.class("faint").children(own.unbilled(worked(words, minutesOf(unbilled)))),
            ),
        Front(h, {
          props: { name: "time", title: editing === "new" ? own.enter : entry === undefined ? null : own.edit },
          slots: { form: h.div.key(editing ?? "none").children(form()) },
        }),
      );
    },
  })
  .pipe(Component.provide([EnterTime.layer, EditTime.layer, RemoveTime.layer]));
