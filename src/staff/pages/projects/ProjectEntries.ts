/** The entries of the time of a project, narrowed down by the address, with what all that are shown come to, and the form for one of them. */
import { Array, Number, Order, Record, Schema, String, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkIconButton } from "#components/Button";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import * as Form from "#components/Form";
import { Icon } from "#components/Icon";
import { Day, type Mood, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { ProjectId, TimeEntryId } from "#domain/Ids";
import {
  minutesIn,
  ProjectView,
  stateOfTime,
  type TimeEntryView,
  TimeInput,
  type TimeSpan,
  TimeState,
} from "#domain/Projects";
import { Colleague } from "#domain/Support";

import { commands } from "../../Client.ts";
import { Clock } from "../../Clock.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { StopTimer, workersIn } from "./Queries.ts";
import { amountsIn } from "./Sums.ts";
import { blankTime, TimeFields } from "./TimeFields.ts";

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
const PauseButton = Action.make("PauseTimeButton", ProjectId, {
  command: StopTimer,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Closed: {} });

const { ProjectTime: address } = Router.navigable(StaffRoute);

const moods = { running: "info", unbilled: "quiet", billed: "good", free: "quiet" } as const satisfies Readonly<
  Record<TimeState, Mood>
>;

/** What runs stands above the rest. */
const runningFirst = Order.mapInput(Order.Boolean, ({ span }: TimeEntryView) => span._tag !== "Running");

/** An entry that can be changed, which one that still runs cannot. */
interface Changeable extends TimeEntryView {
  readonly admin: Colleague;
  readonly span: TimeSpan;
}

export const ProjectEntries = Html.component({
  name: "ProjectEntries",
  props: Schema.Struct({
    project: ProjectView,
    route: StaffRoute.subset(["ProjectTime"]),
    workers: Schema.Array(Colleague),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, clock: Clock },
})
  .make({
    init: () => null,
    update: {
      Closed: ($) => {
        const { params, search } = $.props.route;
        return $.run(address.push({ params, search: Struct.omit(search, ["edit"]) }).pipe(Command.asNoop));
      },
    },
    view: (h) => {
      const { clock, texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document } = messages;
      const { project: shown } = common;
      const { time: own } = texts.projects;
      const { project, workers } = h.props;
      const { params, search } = h.props.route;
      const { id } = params;
      const { billing, costs, tasks, time } = project;
      const back = StaffRoute.ProjectTime.href({ params, search: Struct.omit(search, ["edit"]) });
      const me = visit.session?.id;
      const people = visit.may("projects.edit") ? workersIn(workers, visit.session) : null;
      const isBilledByTime = billing !== null && costs.terms._tag === "Hours";
      const amounts = amountsIn(project, clock.now);
      const titles = Record.fromEntries(Array.map(tasks, (task) => [task.id, task.title] as const));
      const taskOf = ({ taskId }: TimeEntryView) => (taskId === null ? null : (titles[taskId] ?? null));
      const sought = String.toLowerCase(String.trim(search.search ?? ""));
      const rows = Array.sort(
        Array.filter(
          time,
          (entry) =>
            Array.some([taskOf(entry) ?? "", entry.note], (text) =>
              String.includes(sought)(String.toLowerCase(text)),
            ) &&
            (search.person === undefined || entry.admin?.id === search.person) &&
            (search.task === undefined || (entry.taskId ?? "none") === search.task) &&
            (search.state === undefined || stateOfTime(entry) === search.state),
        ),
        runningFirst,
      );
      const states: Readonly<Record<TimeState, string>> = {
        running: own.running,
        unbilled: own.unbilled,
        billed: own.billed,
        free: own.free,
      };

      const admins = Array.flatMap(time, ({ admin }) => (admin === null ? [] : [admin]));
      const worked = Array.dedupeWith(admins, (one, other) => one.id === other.id);
      const changeable = Array.flatMap(time, (entry): ReadonlyArray<Changeable> => {
        const { admin, billed, span } = entry;
        const isTheirs = admin !== null && (admin.id === me || visit.may("projects.edit"));
        return isTheirs && billed === null && span._tag !== "Running" ? [{ ...entry, admin, span }] : [];
      });

      /** What can still be done with an entry. */
      const deedOf = (entry: TimeEntryView) => {
        if (entry.billed !== null) {
          return visit.sees("Billable")
            ? LinkIconButton(h, {
                icon: "lock",
                label: own.billed,
                isBare: true,
                href: StaffRoute.Billable.href({ params: { id: entry.billed.billableId } }),
              })
            : h.span.class("faint").attr("title", own.billed).children(Icon(h, "lock"));
        }
        if (entry.span._tag === "Running") {
          return (
            entry.admin?.id === me &&
            PauseButton(h, {
              key: entry.id,
              props: { subject: id, label: texts.projects.project.stop, icon: "pause", isBare: true },
            })
          );
        }
        return (
          Array.some(changeable, (each) => each.id === entry.id) &&
          LinkIconButton(h, {
            icon: "edit",
            label: common.edit,
            isBare: true,
            href: StaffRoute.ProjectTime.href({ params, search: { ...search, edit: entry.id } }),
          })
        );
      };

      const money = (amount: Amount.Amount | undefined) =>
        billing === null || amount === undefined ? "–" : format.money({ amount, currency: billing.currency });
      const minutes = Number.sumAll(Array.map(rows, ({ span }) => minutesIn(span, clock.now)));
      const all = Amount.sumAll(Array.flatMap(rows, (entry) => Array.fromNullishOr(amounts[entry.id])));

      return h.div.class("stack").children(
        Array.isReadonlyArrayNonEmpty(time) &&
          Filter(
            h,
            FilterText({ label: common.search, name: "search", value: search.search }),
            FilterChoice({
              label: own.who,
              name: "person",
              value: search.person,
              options: Array.map(worked, ({ id: value, name: label }) => ({ value, label })),
            }),
            FilterChoice({
              label: shown.task,
              name: "task",
              value: search.task,
              options: [
                ...Array.map(tasks, (task) => ({ value: task.id, label: task.title })),
                { value: "none", label: own.noTask },
              ],
            }),
            isBilledByTime &&
              FilterChoice({
                label: own.state,
                name: "state",
                value: search.state,
                options: Array.map(TimeState.literals, (value) => ({ value, label: states[value] })),
              }),
          ),
        Table(h, words, {
          rows,
          key: (entry) => entry.id,
          empty: { text: Array.isReadonlyArrayEmpty(time) ? own.empty : common.notFound, add: null },
          columns: [
            {
              name: shown.task,
              cell: (entry) =>
                h.div(
                  h.span.class(entry.taskId === null && "faint").children(taskOf(entry) ?? own.noTask),
                  entry.note !== "" && h.div.class("faint small").children(entry.note),
                ),
            },
            { name: own.who, cell: ({ admin }) => admin?.name ?? own.former },
            {
              name: own.day,
              cell: ({ span }) => Day(h, words, span._tag === "Day" ? span.day : format.dayOf(span.startedAt)),
            },
            {
              name: own.clock,
              cell: ({ span }) =>
                span._tag === "Clock"
                  ? format.times(span)
                  : span._tag === "Running"
                    ? own.since(format.time(span.startedAt))
                    : null,
            },
            {
              name: own.state,
              cell: (entry) => {
                const state = stateOfTime(entry);
                return (isBilledByTime || state === "running") && Status(h, moods[state], states[state]);
              },
            },
            {
              name: shown.duration,
              isNumber: true,
              cell: ({ span }) => format.worked(minutesIn(span, clock.now)),
            },
            ...(isBilledByTime
              ? [{ name: document.amount, isNumber: true, cell: (entry: TimeEntryView) => money(amounts[entry.id]) }]
              : []),
            { name: null, cell: deedOf },
          ],
          total: isBilledByTime ? [format.worked(minutes), money(all)] : [format.worked(minutes)],
        }),
        Editing(h, search.edit, changeable, {
          adding: {
            title: own.enter,
            form: () =>
              me === undefined
                ? h.div()
                : EnterForm(h, {
                    props: { subject: id, initial: blankTime(me, words.today) },
                    onEmit: { Sent: () => Message.Closed() },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        ...TimeFields(h, h.reads, form, project, people),
                        fields.finish(common.save, back),
                      );
                    },
                  }),
          },
          changing: {
            title: own.edit,
            form: ({ admin, id: entryId, isCharged, note, span, taskId }) =>
              EditForm(h, {
                props: {
                  subject: { id, entryId },
                  initial: { adminId: admin.id, taskId, span, note, isCharged },
                },
                onEmit: { Sent: () => Message.Closed() },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    ...TimeFields(h, h.reads, form, project, people),
                    fields.finish(
                      common.save,
                      back,
                      undefined,
                      RemoveButton(h, {
                        props: {
                          subject: { id, entryId },
                          label: common.remove,
                          look: "bad",
                          doubt: { question: own.removeQuestion, consequence: own.removeConsequence },
                        },
                      }),
                    ),
                  );
                },
              }),
          },
        }),
      );
    },
  })
  .pipe(Component.provide([EnterTime.layer, EditTime.layer, RemoveTime.layer, StopTimer.layer]));
