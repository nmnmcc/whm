/** The daily work: whether it is done every day, what it did on each day, and having it done at once. */
import { List } from "@nmnmcc/material/List";
import { Array, Match, Number, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Badge, Empty, Facts, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { addDays, type CalendarDate } from "#domain/CalendarDate";
import { type DailyCount, type DailySubject, DailyTask } from "#domain/DailyWork";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, DomainLink, InvoiceLink, OrderLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCounts } from "../../Waiting.ts";
import { EntryLine, Message, opening, Panes } from "./Log.ts";
import { TroubleText } from "./TroubleText.ts";

class ListDailyDays extends UiHttpApi.QueryService<ListDailyDays>()("staff/ListDailyDays", {
  ...queries,
  group: "logs",
  endpoint: "dailyDays",
}) {}
class GetDailyDay extends UiHttpApi.QueryService<GetDailyDay>()("staff/GetDailyDay", {
  ...queries,
  group: "logs",
  endpoint: "dailyDay",
}) {}
class OrderDaily extends UiHttpApi.CommandService<OrderDaily>()("staff/OrderDaily", {
  ...commands,
  group: "logs",
  endpoint: "orderDaily",
}) {}

const DailyButton = Action.make("DailyButton", Schema.Null, { command: OrderDaily, args: () => ({}) });

const sumOf = (counts: ReadonlyArray<DailyCount>, key: "done" | "failed"): number =>
  Number.sumAll(Array.map(counts, (count) => count[key]));

export const DailyWork = Html.component({
  name: "DailyWork",
  props: Schema.Struct({ route: StaffRoute.subset(["DailyWork"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    days: {
      query: ListDailyDays,
      args: ({ props: { route } }) =>
        route.search.before === undefined ? { query: {} } : { query: { before: route.search.before } },
    },
    day: {
      query: GetDailyDay,
      args: ({ props: { route } }) => {
        const { earlier, only, open, task } = route.search;
        return open === undefined
          ? undefined
          : {
              params: { day: open },
              query: {
                ...(task === undefined ? {} : { task }),
                ...(only === undefined ? {} : { only }),
                ...(earlier === undefined ? {} : { before: earlier }),
              },
            };
      },
    },
    counts: { query: GetCounts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Opened: ($, { id }) => $.run(opening(id)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, openedAt } = words;
      const { vocabulary } = messages;
      const { calls, daily: own } = texts.logs;
      const { search } = h.props.route;
      const { before, open } = search;
      const listed = before === undefined ? {} : { before };

      const today = format.dayOf(openedAt);
      const nameOf = (day: CalendarDate) =>
        day === today ? texts.logs.today : day === addDays(today, -1) ? texts.logs.yesterday : format.day(day);

      const linkTo = Match.typeTags<DailySubject>()({
        Customer: ({ customer }) => CustomerLink(h, visit, customer),
        Invoice: ({ customer, invoice }) =>
          h.div(InvoiceLink(h, words, visit, invoice), h.div.class("small").children(CustomerLink(h, visit, customer))),
        Order: ({ customer, order }) =>
          h.div(OrderLink(h, visit, order), h.div.class("small").children(CustomerLink(h, visit, customer))),
        Service: ({ customer, service }) =>
          h.div(ServiceLink(h, words, visit, service), h.div.class("small").children(CustomerLink(h, visit, customer))),
        Domain: ({ customer, ...domain }) =>
          h.div(DomainLink(h, words, visit, domain), h.div.class("small").children(CustomerLink(h, visit, customer))),
        Ticket: ({ customer, id, number, subject }) =>
          h.div(
            visit.sees("Ticket")
              ? h.a.attr("href", StaffRoute.Ticket.href({ params: { id } })).children(`${number} – ${subject}`)
              : number,
            customer !== null && h.div.class("small").children(CustomerLink(h, visit, customer)),
          ),
      });
      const statusOf = Match.typeTags<DailySubject>()({
        Customer: () => null,
        // The link says it.
        Invoice: () => null,
        Order: () => null,
        Service: ({ status }) => vocabulary.serviceStatus[status],
        Domain: ({ status }) => vocabulary.domainStatus[status],
        Ticket: ({ status }) => vocabulary.ticketStatus[status],
      });

      /** What was done on the day that is open, and for whom. */
      const entry = (day: CalendarDate) =>
        Loaded(h, words, h.queries.day, ({ entries, summary }) =>
          h.article.class("stack").children(
            h.h2(format.day(day)),
            Facts(h, [[own.ended, summary.endedAt === null ? own.under : Moment(h, words, summary.endedAt)]]),
            Table(h, words, {
              rows: summary.counts,
              key: ({ task }) => task,
              empty: own.nothing,
              columns: [
                {
                  name: own.what,
                  cell: ({ task }) =>
                    h.a
                      .attr("href", StaffRoute.DailyWork.href({ search: { ...listed, open: day, task } }))
                      .children(vocabulary.dailyTask[task]),
                },
                { name: own.done, cell: ({ done }) => format.number(done), isNumber: true, needsName: true },
                {
                  name: own.failed,
                  cell: ({ failed }) => (failed > 0 ? Badge(h, "bad", format.number(failed)) : format.number(failed)),
                  isNumber: true,
                  needsName: true,
                },
              ],
            }),
            Filter(
              h,
              FilterChoice({
                label: own.what,
                name: "task",
                value: search.task,
                options: Array.map(DailyTask.literals, (value) => ({ value, label: vocabulary.dailyTask[value] })),
              }),
              FilterChoice({
                label: calls.result,
                name: "only",
                value: search.only,
                options: [{ value: "failed", label: own.onlyFailed }],
              }),
            ),
            Table(h, words, {
              rows: entries.entries,
              key: ({ id }) => id,
              empty: messages.common.nothing,
              columns: [
                { name: own.what, cell: ({ task }) => vocabulary.dailyTask[task] },
                { name: own.subject, cell: ({ subject }) => subject && linkTo(subject) },
                { name: own.now, cell: ({ subject }) => subject && statusOf(subject) },
                { name: own.trouble, cell: ({ trouble }) => trouble && TroubleText(h, words, texts, trouble) },
              ],
            }),
            Pager(h, words, search.earlier, nextOf(entries), (more) =>
              StaffRoute.DailyWork.href({
                search: {
                  ...Struct.omit(search, ["earlier"]),
                  ...(more.before === undefined ? {} : { earlier: more.before }),
                },
              }),
            ),
          ),
        );

      return Page(h, {
        props: { title: texts.titles.DailyWork },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              about: own.about,
              actions: [
                visit.may("settings") &&
                  DailyButton(h, { props: { subject: null, label: own.order, success: own.ordered } }),
              ],
            }),
            Loaded(h, words, h.queries.counts, ({ daily }) =>
              h.div(daily.isLate && h.p.class("notice notice-bad").attr("role", "alert").children(own.late)),
            ),
            Panes(h, {
              list: (isWide) =>
                Loaded(h, words, h.queries.days, (days) =>
                  h.div.class("stack").children(
                    Array.isReadonlyArrayNonEmpty(days.entries)
                      ? List(h, { label: own.days, variant: "segmented" }).children(
                          ...Array.map(days.entries, ({ beganAt, counts, day, endedAt }) => {
                            const failed = sumOf(counts, "failed");
                            return EntryLine(h, words, {
                              id: day,
                              title: nameOf(day),
                              about: [
                                endedAt === null ? own.under : own.doneCount(format.count(sumOf(counts, "done"))),
                                failed > 0 ? own.failedCount(format.count(failed)) : "",
                              ],
                              createdAt: endedAt ?? beganAt,
                              icon: failed > 0 ? "error" : endedAt === null ? "pending" : "task_alt",
                              isBad: failed > 0,
                              href: StaffRoute.DailyWork.href({ search: { ...listed, open: day } }),
                              isOpen: day === open,
                              isWide,
                            });
                          }),
                        )
                      : Empty(h, { icon: "event_repeat", text: own.none }),
                    Pager(
                      h,
                      words,
                      before,
                      nextOf({ ...days, entries: Array.map(days.entries, ({ day }) => ({ id: day })) }),
                      (more) => StaffRoute.DailyWork.href({ search: more }),
                    ),
                  ),
                ),
              entry: open === undefined ? null : entry(open),
              back: { label: texts.logs.toList, href: StaffRoute.DailyWork.href({ search: listed }) },
              none: own.choose,
              icon: "event_repeat",
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([ListDailyDays.layer, GetDailyDay.layer, OrderDaily.layer, GetCounts.layer, PatchAddress.layer]),
  );
