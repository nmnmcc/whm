/** One task of the daily work: its rule, what it will do next, and what it has done lately. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Columns } from "#components/Chart";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Beside, Figures, Head, Part } from "#components/Record";
import { Day, Facts, Moment, Status } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { type DailyPlan, ruleOf, SwitchableTask } from "#domain/DailyRules";
import { ScheduledTask } from "#domain/DailySchedule";
import { isLimited } from "#domain/DailyWork";
import { DailyRunId } from "#domain/Ids";
import { sectionOf } from "#domain/Settings";

import { outside, queries } from "../../Client.ts";
import { CustomerLink, InvoiceNumber } from "../../Links.ts";
import { addressOfRules } from "../../Navigation.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  conditionText,
  DailyButton,
  GetDailyPlan,
  ObjectLink,
  OrderDaily,
  subjectStatus,
  SwitchTask,
  TaskSwitch,
} from "./Daily.ts";
import { ListSchedule } from "./Scheduled.ts";
import { TroubleText } from "./TroubleText.ts";

class GetDailyDue extends UiHttpApi.QueryService<GetDailyDue>()("staff/GetDailyDue", {
  ...outside,
  group: "logs",
  endpoint: "dailyDue",
}) {}
class GetTaskHistory extends UiHttpApi.QueryService<GetTaskHistory>()("staff/GetTaskHistory", {
  ...queries,
  group: "logs",
  endpoint: "dailyTask",
}) {}

/** What is known for each day ahead. For the rest it is only known what there is to do now. */
const isScheduled = Schema.is(ScheduledTask);
const isSwitchable = Schema.is(SwitchableTask);

const { DailyRun: run } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Ordered: { id: DailyRunId } });

type Planned = DailyPlan["tasks"][number];

export const DailyTask = Html.component({
  name: "DailyTask",
  props: Schema.Struct({ route: StaffRoute.subset(["DailyTask"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    plan: { query: GetDailyPlan, args: () => ({}) },
    history: { query: GetTaskHistory, args: ({ props: { route } }) => ({ params: route.params }) },
    schedule: {
      query: ListSchedule,
      args: ({
        props: {
          route: {
            params: { task },
          },
        },
      }) => (isScheduled(task) ? { query: { task } } : undefined),
    },
    due: {
      query: GetDailyDue,
      args: ({ props: { route } }) => (isScheduled(route.params.task) ? undefined : { params: route.params }),
    },
  },
})
  .make({
    init: () => null,
    update: { Ordered: ($, { id }) => $.run(run.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { daily: own } = texts.logs;
      const { task } = h.props.route.params;

      const order = (look: "main" | "side") =>
        DailyButton(h, {
          props: { subject: [task], label: own.orderOne, look, success: own.ordered },
          onEmit: { Done: ({ result }) => Message.Ordered({ id: result }) },
        });

      const stateOf = ({ condition, last }: Planned) =>
        condition === null
          ? Status(h, "quiet", texts.setup.isOff)
          : last !== null && last.heldBack !== null
            ? Status(h, "warn", own.heldBack(format.number(last.heldBack)))
            : Status(h, "good", texts.setup.isOn);

      const scheduled = () =>
        Loaded(h, words, h.queries.schedule, (schedule) =>
          Part(
            h,
            {
              title: texts.titles.Automation,
              more:
                nextOf(schedule) !== undefined &&
                isScheduled(task) &&
                h.a.attr("href", StaffRoute.Automation.href({ search: { task } })).children(texts.logs.toList),
            },
            Table(h, words, {
              rows: schedule.entries,
              key: ({ id }) => id,
              empty: { text: own.plan.nothing, add: null },
              columns: [
                {
                  name: own.subject,
                  cell: ({ invoice, subject }) =>
                    h.div(
                      ObjectLink(h, words, visit, subject),
                      invoice !== null &&
                        subject._tag !== "Invoice" &&
                        h.div.class("small").children(InvoiceNumber(h, words, visit, invoice)),
                    ),
                },
                {
                  name: texts.titles.Customer,
                  cell: ({ subject }) => CustomerLink(h, words, visit, subject.customer),
                },
                { name: own.plan.date, cell: ({ day }) => Day(h, words, day) },
                { name: own.plan.amount, isNumber: true, cell: ({ amount }) => amount && format.money(amount) },
              ],
            }),
          ),
        );

      const due = () =>
        Loaded(h, words, h.queries.due, ({ count, subjects }) => {
          const rows = Array.map(subjects, (subject, place) => ({ subject, place }));
          return Part(
            h,
            { title: own.due },
            count > 0 && rows.length === 0
              ? h.p(own.dueCount(format.count(count)))
              : Table(h, words, {
                  rows,
                  // A record can be there more than once.
                  key: ({ place }) => `${place}`,
                  empty: { text: own.dueNothing, add: null },
                  columns: [
                    { name: own.subject, cell: ({ subject }) => ObjectLink(h, words, visit, subject) },
                    {
                      name: texts.titles.Customer,
                      cell: ({ subject }) => CustomerLink(h, words, visit, subject.customer),
                    },
                    { name: own.now, cell: ({ subject }) => subjectStatus(words, subject) },
                  ],
                }),
            rows.length > 0 &&
              rows.length < count &&
              h.p.class("small faint").children(own.dueFirst(format.count(rows.length))),
          );
        });

      const history = () =>
        Loaded(h, words, h.queries.history, ({ entries, weeks }) =>
          h.div.class("stack").children(
            Array.some(weeks, ({ done }) => done > 0) &&
              Columns(
                h,
                own.weekly,
                Array.map(weeks, ({ done, from }) => ({
                  label: format.dayInShort(from),
                  value: done,
                  written: format.number(done),
                })),
              ),
            entries.length > 0 &&
              Part(
                h,
                { title: own.recent },
                Table(h, words, {
                  rows: entries,
                  key: ({ id }) => id,
                  empty: { text: own.nothing, add: null },
                  columns: [
                    {
                      name: own.day,
                      cell: ({ day, runId }) =>
                        h.a
                          .attr("href", StaffRoute.DailyRun.href({ params: { id: runId } }))
                          .children(Day(h, words, day)),
                    },
                    { name: own.subject, cell: ({ subject }) => subject && ObjectLink(h, words, visit, subject) },
                    {
                      name: texts.titles.Customer,
                      cell: ({ subject }) => subject && CustomerLink(h, words, visit, subject.customer),
                    },
                    {
                      name: texts.logs.calls.result,
                      cell: ({ trouble }) =>
                        trouble === null
                          ? Status(h, "good", own.done)
                          : h.div(Status(h, "bad", own.failed), TroubleText(h, { texts, words }, trouble)),
                    },
                  ],
                }),
              ),
          ),
        );

      const rule = ({ condition, limit }: Planned) =>
        Part(
          h,
          { title: own.rule },
          isSwitchable(task) &&
            TaskSwitch(h, {
              props: {
                subject: task,
                id: task,
                isOn: condition !== null,
                isOff: !visit.may("settings.change"),
                label: texts.setup.isOn,
                told: own.switched,
              },
            }),
          Facts(h, [
            [own.condition.name, condition && conditionText(h.reads, condition)],
            [own.limit, isLimited(task) ? (limit === null ? own.unlimited : format.number(limit)) : null],
          ]),
        );

      const decidedBy = ruleOf[task];
      const title = own.tasks[task];

      return Page(h, {
        props: { title },
        view: (page) =>
          Loaded(h, words, h.queries.plan, ({ nextAt, tasks }) =>
            Option.match(
              Array.findFirst(tasks, (one) => one.task === task),
              {
                onNone: () => h.p(messages.common.notFound),
                onSome: (planned) =>
                  h.section.class("stack").children(
                    Head(h, {
                      title: page.title(h.h1),
                      state: stateOf(planned),
                      actions: [
                        order(planned.last !== null && planned.last.heldBack !== null ? "main" : "side"),
                        visit.sees("Settings") &&
                          decidedBy !== undefined &&
                          LinkButton(h, {
                            label: texts.titles.Settings,
                            icon: "settings",
                            href: addressOfRules(sectionOf[decidedBy]),
                          }),
                      ],
                    }),
                    Figures(h, [
                      [
                        own.last,
                        planned.last &&
                          h.a
                            .attr("href", StaffRoute.DailyRun.href({ params: { id: planned.last.runId } }))
                            .children(Moment(h, words, planned.last.endedAt)),
                      ],
                      [own.lastCount, planned.last && format.number(planned.last.done)],
                      [
                        own.failed,
                        planned.last === null || planned.last.failed === 0
                          ? null
                          : h.span.class("late").children(format.number(planned.last.failed)),
                      ],
                      [own.next, planned.condition && Moment(h, words, nextAt)],
                      [own.nextCount, planned.next === null ? null : format.number(planned.next)],
                    ]),
                    Beside(h, [rule(planned)], isScheduled(task) ? scheduled() : due(), history()),
                  ),
              },
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetDailyPlan.layer,
      GetTaskHistory.layer,
      ListSchedule.layer,
      GetDailyDue.layer,
      OrderDaily.layer,
      SwitchTask.layer,
    ]),
  );
