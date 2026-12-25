/** What the pages about the daily work share: their top, how one time that it was done is called, and having it done. */
import { Array, DateTime, Option, Order, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Day } from "#components/Show";
import * as Toggle from "#components/Toggle";
import { type Wording, Words } from "#components/Words";
import { SwitchableTask, TaskCondition } from "#domain/DailyRules";
import { DailyCause, type DailyDay, DailyOrder, type DailyRun, DailySubject } from "#domain/DailyWork";
import { DailyRunId } from "#domain/Ids";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, DomainLink, InvoiceLink, OrderLink, type Reader, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetCounts } from "../../Waiting.ts";

export class GetDailyPlan extends UiHttpApi.QueryService<GetDailyPlan>()("staff/GetDailyPlan", {
  ...queries,
  group: "logs",
  endpoint: "dailyTasks",
}) {}
class GetDailyDays extends UiHttpApi.QueryService<GetDailyDays>()("staff/GetDailyDays", {
  ...queries,
  group: "logs",
  endpoint: "dailyDays",
}) {}
export class SwitchTask extends UiHttpApi.CommandService<SwitchTask>()("staff/SwitchTask", {
  ...commands,
  group: "logs",
  endpoint: "switchTask",
}) {}
export class OrderDaily extends UiHttpApi.CommandService<OrderDaily>()("staff/OrderDaily", {
  ...commands,
  group: "logs",
  endpoint: "orderDaily",
}) {}

/** Has some tasks done at once, or all of them with `null`. The page then shows what comes of it. */
export const DailyButton = Action.make("DailyButton", DailyOrder.fields.tasks, {
  command: OrderDaily,
  args: (tasks) => ({ payload: { tasks } }),
  needs: "settings.change",
});

interface Reads {
  readonly words: Wording;
  readonly texts: StaffTexts;
}

/** Whoever has ordered something sees how it goes. */
export const often = "3 seconds";
export const isGoingOn = ({ progress }: DailyRun): boolean => progress === "waiting" || progress === "under_way";

/** When it began, or else when it was ordered. */
export const startOf = ({ beganAt, orderedAt }: DailyRun): DateTime.Utc => beganAt ?? orderedAt;

/** How long it took, once it is over. */
export const tookOf = ({ format }: Wording, { beganAt, endedAt, progress }: DailyRun): string | null =>
  progress === "over" && beganAt !== null && endedAt !== null
    ? format.duration(DateTime.distance(beganAt, endedAt))
    : null;

/** What was done one time, in the words of a title. */
export const runTitle = ({ texts, words }: Reads, { tasks }: Pick<DailyRun, "tasks">): string =>
  tasks === null
    ? texts.logs.daily.allTasks
    : tasks.length === 1
      ? words.messages.vocabulary.dailyTask[tasks[0]]
      : texts.logs.daily.some(words.format.count(tasks.length));

export const causeText = ({ texts, words }: Reads, cause: DailyCause): string =>
  DailyCause.match(cause, {
    Hour: () => texts.logs.daily.by.hour,
    Staff: ({ name }) => texts.logs.daily.by.staff(name ?? words.messages.vocabulary.actorKind.admin),
    Command: () => texts.logs.daily.by.command,
  });

/** Says so if the work should have been done and was not. */
export const DailyLate = Html.component({
  name: "DailyLate",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { counts: { query: GetCounts, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      Loaded(h, h.reads.words, h.queries.counts, ({ daily }) =>
        h.div(
          daily?.isLate === true &&
            h.p.class("notice notice-bad").attr("role", "alert").children(h.reads.texts.logs.daily.late),
        ),
      ),
  })
  .pipe(Component.provide(GetCounts.layer));

/** How all of the work went on each of the last days, with the way to each. One of them can be the page that this is on. */
export const Lately = Html.component({
  name: "Lately",
  props: Schema.Struct({ id: Schema.NullOr(DailyRunId) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { days: { query: GetDailyDays, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { daily: own } = texts.logs;

      const lookOf = ({ day, run }: DailyDay) => {
        const name = format.day(day);
        if (run === null) return { look: "day-unused", label: own.onDay.none(name) };
        if (run.failed > 0) return { look: "day-failed", label: own.onDay.failed(name, format.number(run.failed)) };
        if (run.heldBack > 0) return { look: "day-failed", label: own.onDay.waits(name) };
        if (run.progress === "over") return { look: "day-good", label: own.onDay.well(name) };
        return {
          look: run.progress === "broken_off" ? "day-failed" : "day-unused",
          label: own.plan.about(name, own.progress[run.progress]),
        };
      };

      return Loaded(h, words, h.queries.days, (days) => {
        const ends = [...Option.toArray(Array.head(days)), ...Option.toArray(Array.last(days))];
        return h.div.class("card stack").children(
          h.nav
            .class("days days-wide")
            .attr("aria-label", own.lately)
            .children(
              ...Array.map(days, (one) => {
                const { label, look } = lookOf(one);
                return one.run === null
                  ? h.span.key(one.day).class(look).attrs({ role: "img", "aria-label": label, title: label })
                  : h.a
                      .key(one.day)
                      .class(look)
                      .attrs({
                        href: StaffRoute.DailyRun.href({ params: { id: one.run.id } }),
                        "aria-label": label,
                        title: label,
                        "aria-current": one.run.id === h.props.id ? "page" : undefined,
                      });
              }),
            ),
          h.div
            .class("row-apart faint small")
            .children(...Array.map(ends, ({ day }) => h.span.key(day).children(Day(h, words, day)))),
        );
      });
    },
  })
  .pipe(Component.provide(GetDailyDays.layer));

/** When a task does something, by the rules of the operator. */
export const conditionText = ({ texts, words }: Reads, condition: TaskCondition): string => {
  const { condition: own } = texts.logs.daily;
  const { format } = words;
  const listed = (days: ReadonlyArray<number>) => format.list(Array.map(days, format.days));
  return TaskCondition.match(condition, {
    Daily: () => own.daily,
    Monthly: () => own.monthly,
    OwnDay: () => own.ownDay,
    MonthDay: ({ day }) => own.monthDay(format.number(day)),
    Months: ({ months }) => own.months(format.count(months)),
    Around: ({ days, mark }) => {
      const before = Array.map(
        Array.filter(days, (day) => day < 0),
        (day) => -day,
      );
      const after = Array.filter(days, (day) => day > 0);
      return Array.join(
        [
          ...(before.length > 0 ? [own.before(listed(Array.sort(before, Order.flip(Order.Number))), mark)] : []),
          ...(Array.contains(days, 0) ? [own.on(mark)] : []),
          ...(after.length > 0 ? [own.after(listed(Array.sort(after, Order.Number)), mark)] : []),
        ],
        " · ",
      );
    },
  });
};

/** Switches a task on and off. */
export const TaskSwitch = Toggle.make("TaskSwitch", SwitchableTask, (task, on) =>
  SwitchTask.make({ params: { task }, payload: { on } }),
);

/** Leads to what something is done for. */
export const ObjectLink = <M>(h: Html.H<M>, words: Wording, reader: Reader, subject: DailySubject) =>
  DailySubject.match(subject, {
    Customer: ({ customer }) => CustomerLink(h, words, reader, customer),
    Invoice: ({ invoice }) => InvoiceLink(h, words, reader, invoice),
    Order: ({ order }) => OrderLink(h, reader, order),
    Service: ({ service }) => ServiceLink(h, words, reader, service),
    Domain: ({ id, name }) => DomainLink(h, words, reader, { id, name }),
  });

/** The state in which that is now, unless its link says it. */
export const subjectStatus = ({ messages: { vocabulary } }: Wording, subject: DailySubject): string | null =>
  subject._tag === "Service"
    ? vocabulary.serviceStatus[subject.status]
    : subject._tag === "Domain"
      ? vocabulary.domainStatus[subject.status]
      : null;
