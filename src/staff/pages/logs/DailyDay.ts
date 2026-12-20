/** What the daily work did on one day, for whom, and what it could not do. */
import { Array, Match, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice } from "#components/Filter";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Facts, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { type DailySubject, DailyTask } from "#domain/DailyWork";

import { queries } from "../../Client.ts";
import { CustomerLink, DomainLink, InvoiceLink, OrderLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { TroubleText } from "./TroubleText.ts";

class GetDailyDay extends UiHttpApi.QueryService<GetDailyDay>()("staff/GetDailyDay", {
  ...queries,
  group: "logs",
  endpoint: "dailyDay",
}) {}

export const DailyDay = Html.component({
  name: "DailyDay",
  props: Schema.Struct({ route: StaffRoute.subset(["DailyDay"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    found: {
      query: GetDailyDay,
      args: ({ props: { route } }) => ({ params: route.params, query: route.search }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { vocabulary } = messages;
      const { calls, daily: own, failures } = texts.logs;
      const { params, search } = h.props.route;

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

      return LoadedPage(h, words, h.queries.found, ({ entries, summary }) =>
        Page(h, {
          props: { title: `${texts.titles.DailyDay}: ${format.day(summary.day)}` },
          view: (page) =>
            h.section.class("stack-l stack").children(
              h.div.class("stack").children(
                page.title(h.h1),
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
                          .attr("href", StaffRoute.DailyDay.href({ params, search: { task } }))
                          .children(vocabulary.dailyTask[task]),
                    },
                    {
                      name: own.done,
                      cell: ({ done }) => format.number(done),
                      isNumber: true,
                      needsName: true,
                    },
                    {
                      name: own.failed,
                      cell: ({ failed }) =>
                        failed > 0 ? Badge(h, "bad", format.number(failed)) : format.number(failed),
                      isNumber: true,
                      needsName: true,
                    },
                  ],
                }),
              ),
              h.div.class("stack").children(
                Filter(
                  h,
                  words,
                  StaffRoute.DailyDay.href({ params }),
                  FilterChoice(h, words, {
                    label: own.what,
                    name: "task",
                    value: search.task,
                    options: Array.map(DailyTask.literals, (value) => ({ value, label: vocabulary.dailyTask[value] })),
                  }),
                  FilterChoice(h, words, {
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
                    {
                      name: failures.trouble,
                      cell: ({ trouble }) => trouble && TroubleText(h, words, texts, trouble),
                    },
                  ],
                }),
                Pager(h, words, search.before, nextOf(entries), (more) =>
                  StaffRoute.DailyDay.href({ params, search: { ...search, ...more } }),
                ),
              ),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide(GetDailyDay.layer));
