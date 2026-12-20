/** What waits for someone, how much there is of everything, and what came in. */
import { Array, Number, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { isRequired } from "#domain/Health";
import { isWaitingTicket } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Tile } from "../../Tile.ts";
import { Visit } from "../../Visit.ts";
import { GetCounts, GetFirstSteps } from "./Counts.ts";

class GetIncome extends UiHttpApi.QueryService<GetIncome>()("staff/GetIncome", {
  ...queries,
  group: "overview",
  endpoint: "income",
}) {}
/** Departments have tickets of their own, so these are counted for whoever looks. */
class CountTickets extends UiHttpApi.QueryService<CountTickets>()("staff/CountTickets", {
  ...queries,
  group: "staffTickets",
  endpoint: "counts",
}) {}

export const Overview = Html.component({
  name: "Overview",
  props: Schema.Struct({ route: StaffRoute.subset(["Overview"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    counts: { query: GetCounts, args: () => ({}) },
    steps: { query: GetFirstSteps, args: ({ reads: { visit } }) => (visit.sees("FirstSteps") ? {} : undefined) },
    tickets: { query: CountTickets, args: ({ reads: { visit } }) => (visit.sees("Tickets") ? {} : undefined) },
    income: { query: GetIncome, args: ({ reads: { visit } }) => (visit.sees("Report") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { overview: own, report } = texts;

      interface Counted {
        readonly tag: StaffRoute["_tag"];
        readonly label: string;
        readonly count: number;
        readonly href: string;
      }
      const tiles = (all: ReadonlyArray<Counted>, isWaiting: boolean) =>
        h.ul
          .class("tiles")
          .children(
            ...Array.map(all, ({ count, href, label }) =>
              h.li
                .key(label)
                .children(Tile(h, { label, href, value: format.number(count), isWaiting: isWaiting && count > 0 })),
            ),
          );
      const seen = (all: ReadonlyArray<Counted>) => Array.filter(all, ({ tag }) => visit.sees(tag));

      const waitingTickets = pipe(
        AsyncResult.value(h.queries.tickets),
        Option.map((counts) =>
          Number.sumAll(Array.map(counts, ({ count, status }) => (isWaitingTicket(status) ? count : 0))),
        ),
        Option.getOrElse(() => 0),
      );

      const left = pipe(
        AsyncResult.value(h.queries.steps),
        Option.map(Array.countBy(({ isDone, step }) => !isDone && isRequired(step))),
        Option.getOrElse(() => 0),
      );

      return Page(h, {
        props: { title: texts.titles.Overview },
        view: (page) =>
          h.section.class("stack-l stack").children(
            page.title(h.h1),
            left > 0 &&
              h.p
                .class("notice")
                .children(
                  texts.health.first.left(format.count(left)),
                  " ",
                  h.a.attr("href", StaffRoute.FirstSteps.href()).children(texts.health.first.go),
                ),
            Loaded(h, words, h.queries.counts, (counts) => {
              const waiting = seen([
                {
                  tag: "Orders",
                  label: own.orders,
                  count: counts.pendingOrders,
                  href: StaffRoute.Orders.href({ search: { status: "pending" } }),
                },
                {
                  tag: "Tickets",
                  label: own.tickets,
                  count: waitingTickets,
                  href: StaffRoute.Tickets.href({ search: { status: "waiting" } }),
                },
                {
                  tag: "CancelRequests",
                  label: own.cancellations,
                  count: counts.cancelRequests,
                  href: StaffRoute.CancelRequests.href(),
                },
                {
                  tag: "Services",
                  label: own.services,
                  count: counts.pendingServices,
                  href: StaffRoute.Services.href({ search: { status: "pending" } }),
                },
                { tag: "Failures", label: own.failures, count: counts.failures, href: StaffRoute.Failures.href() },
                {
                  tag: "Invoices",
                  label: own.invoices,
                  count: counts.overdueInvoices,
                  href: StaffRoute.Invoices.href({ search: { status: "unpaid", dueBefore: words.today } }),
                },
              ]);
              const running = seen([
                {
                  tag: "Services",
                  label: own.activeServices,
                  count: counts.activeServices,
                  href: StaffRoute.Services.href({ search: { status: "active" } }),
                },
                {
                  tag: "Domains",
                  label: own.activeDomains,
                  count: counts.activeDomains,
                  href: StaffRoute.Domains.href({ search: { status: "active" } }),
                },
                {
                  tag: "Customers",
                  label: own.activeCustomers,
                  count: counts.activeCustomers,
                  href: StaffRoute.Customers.href({ search: { status: "active" } }),
                },
              ]);
              return h.div
                .class("stack-l stack")
                .children(
                  counts.daily.isLate &&
                    h.p
                      .class("notice notice-bad")
                      .children(
                        texts.logs.daily.late,
                        " ",
                        visit.sees("DailyWork") &&
                          h.a.attr("href", StaffRoute.DailyWork.href()).children(texts.logs.daily.see),
                      ),
                  Array.isReadonlyArrayNonEmpty(waiting) &&
                    h.section
                      .class("stack")
                      .children(
                        h.h2(own.waiting),
                        Array.every(waiting, ({ count }) => count === 0) && h.p(own.quiet),
                        tiles(waiting, true),
                      ),
                  Array.isReadonlyArrayNonEmpty(running) &&
                    h.section.class("stack").children(h.h2(own.running), tiles(running, false)),
                );
            }),
            visit.sees("Report") &&
              h.section.class("stack").children(
                h.div
                  .class("row-apart")
                  .children(
                    h.h2(own.income),
                    h.a
                      .attr("href", StaffRoute.Report.href({ params: { name: "income" } }))
                      .children(report.report.income.title),
                  ),
                Loaded(h, words, h.queries.income, ({ currencies, isConverted, total }) =>
                  h.div.class("stack").children(
                    h.ul
                      .class("tiles")
                      .children(
                        h.li(Tile(h, { label: own.today, value: format.money(total.today) })),
                        h.li(Tile(h, { label: own.month, value: format.money(total.month) })),
                      ),
                    isConverted && h.p.class("faint small").children(report.converted),
                    isConverted &&
                      Table(h, words, {
                        rows: currencies,
                        key: ({ month }) => month.currency.code,
                        columns: [
                          { name: report.column.currency, cell: ({ month }) => format.currency(month.currency.code) },
                          {
                            name: own.today,
                            cell: ({ today }) => format.money(today),
                            isNumber: true,
                            needsName: true,
                          },
                          {
                            name: own.month,
                            cell: ({ month }) => format.money(month),
                            isNumber: true,
                            needsName: true,
                          },
                        ],
                      }),
                  ),
                ),
              ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetCounts.layer, GetFirstSteps.layer, GetIncome.layer, CountTickets.layer]));
