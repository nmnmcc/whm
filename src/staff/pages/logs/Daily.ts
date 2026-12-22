/** What the pages about the daily work share: their top, how one time that it was done is called, and having it done. */
import { Array, Match, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Tabs } from "#components/Frame";
import { Loaded } from "#components/Loaded";
import { Facts, Moment } from "#components/Show";
import { type Wording, Words } from "#components/Words";
import { DailyCause, DailyOrder, type DailyRun, type DailySubject } from "#domain/DailyWork";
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

/** What was done one time, in the words of a title. */
export const runTitle = ({ texts, words }: Reads, { tasks }: Pick<DailyRun, "tasks">): string =>
  tasks === null
    ? texts.titles.DailyWork
    : tasks.length === 1
      ? words.messages.vocabulary.dailyTask[tasks[0]]
      : texts.logs.daily.some(words.format.count(tasks.length));

export const causeText = ({ texts, words }: Reads, cause: DailyCause): string =>
  DailyCause.match(cause, {
    Hour: () => texts.logs.daily.by.hour,
    Staff: ({ name }) => texts.logs.daily.by.staff(name ?? words.messages.vocabulary.actorKind.admin),
    Command: () => texts.logs.daily.by.command,
  });

const pages = ["DailyWork", "DailyTasks"] as const;

/** Whether it is done every day, when it is done again, and the way from what was done to the tasks. */
export const DailyTop = Html.component({
  name: "DailyTop",
  props: Schema.Struct({ current: Schema.Literals(pages) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    plan: { query: GetDailyPlan, args: () => ({}) },
    counts: { query: GetCounts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { daily: own } = texts.logs;
      const labels = { DailyWork: own.history, DailyTasks: own.parts };
      return h.div.class("stack").children(
        Loaded(h, words, h.queries.counts, ({ daily }) =>
          h.div(daily.isLate && h.p.class("notice notice-bad").attr("role", "alert").children(own.late)),
        ),
        Loaded(h, words, h.queries.plan, ({ nextAt }) => Facts(h, [[own.next, Moment(h, words, nextAt)]])),
        Tabs(
          h,
          texts.titles.DailyWork,
          Array.map(pages, (page) => ({
            href: StaffRoute[page].href(),
            label: labels[page],
            current: page === h.props.current ? "page" : undefined,
          })),
        ),
      );
    },
  })
  .pipe(Component.provide([GetDailyPlan.layer, GetCounts.layer]));

/** Leads to what something is done for. */
export const SubjectLink = <M>(h: Html.H<M>, words: Wording, reader: Reader, subject: DailySubject) => {
  const link = Match.typeTags<Exclude<DailySubject, { readonly _tag: "Customer" }>>()({
    Invoice: ({ invoice }) => InvoiceLink(h, words, reader, invoice),
    Order: ({ order }) => OrderLink(h, reader, order),
    Service: ({ service }) => ServiceLink(h, words, reader, service),
    Domain: ({ id, name }) => DomainLink(h, words, reader, { id, name }),
  });
  const customer = CustomerLink(h, words, reader, subject.customer);
  return subject._tag === "Customer" ? customer : h.div(link(subject), h.div.class("small").children(customer));
};

/** The state in which that is now, unless its link says it. */
export const subjectStatus = ({ messages: { vocabulary } }: Wording, subject: DailySubject): string | null =>
  subject._tag === "Service"
    ? vocabulary.serviceStatus[subject.status]
    : subject._tag === "Domain"
      ? vocabulary.domainStatus[subject.status]
      : null;
