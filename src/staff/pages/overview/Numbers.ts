/** What is counted: what waits for someone, how much there is of everything, and what came in. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { Earned } from "#domain/Reports";
import { moduleName } from "#localization/Cells";

import { Change } from "../../Change.ts";
import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Tile } from "../../Tile.ts";
import { Visit } from "../../Visit.ts";
import { CountTickets, GetCounts, waitingOf } from "../../Waiting.ts";
import { ListBalances } from "../billing/Balances.ts";

class GetIncome extends UiHttpApi.QueryService<GetIncome>()("staff/GetIncome", {
  ...queries,
  group: "overview",
  endpoint: "income",
}) {}

interface Counted {
  readonly tag: StaffRoute["_tag"];
  readonly label: string;
  readonly count: number;
  readonly href: string;
}

const tiles = <M>(
  h: Html.H<M>,
  format: { readonly number: (value: number) => string },
  all: ReadonlyArray<Counted>,
  isWaiting: boolean,
) =>
  h.ul
    .class("tiles")
    .children(
      ...Array.map(all, ({ count, href, label }) =>
        h.li
          .key(label)
          .children(Tile(h, { label, href, value: format.number(count), isWaiting: isWaiting && count > 0 })),
      ),
    );

export const Waiting = Html.component({
  name: "Waiting",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    counts: { query: GetCounts, args: () => ({}) },
    tickets: { query: CountTickets, args: ({ reads: { visit } }) => (visit.sees("Tickets") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { overview: own } = texts;
      return Loaded(h, words, h.queries.counts, (counts) => {
        const waits = waitingOf(
          counts,
          Option.getOrElse(AsyncResult.value(h.queries.tickets), () => []),
        );
        const all: ReadonlyArray<Counted> = [
          {
            tag: "Orders",
            label: own.orders,
            count: waits.Orders,
            href: StaffRoute.Orders.href({ search: { status: "pending" } }),
          },
          {
            tag: "Tickets",
            label: own.tickets,
            count: waits.Tickets,
            href: StaffRoute.Tickets.href({ search: { status: "waiting" } }),
          },
          {
            tag: "CancelRequests",
            label: own.cancellations,
            count: waits.CancelRequests,
            href: StaffRoute.CancelRequests.href(),
          },
          {
            tag: "Services",
            label: own.services,
            count: waits.Services,
            href: StaffRoute.Services.href({ search: { status: "pending" } }),
          },
          { tag: "Failures", label: own.failures, count: waits.Failures, href: StaffRoute.Failures.href() },
          {
            tag: "Invoices",
            label: own.invoices,
            count: counts.overdueInvoices,
            href: StaffRoute.Invoices.href({ search: { status: "unpaid", dueBefore: words.today } }),
          },
        ];
        const seen = Array.filter(all, ({ tag }) => visit.sees(tag));
        return h.div
          .class("stack")
          .children(
            Array.every(seen, ({ count }) => count === 0) && h.p(own.quiet),
            tiles(h, words.format, seen, true),
          );
      });
    },
  })
  .pipe(Component.provide([GetCounts.layer, CountTickets.layer]));

export const Running = Html.component({
  name: "Running",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { counts: { query: GetCounts, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { overview: own } = texts;
      return Loaded(h, words, h.queries.counts, (counts) => {
        const all: ReadonlyArray<Counted> = [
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
        ];
        return tiles(
          h,
          words.format,
          Array.filter(all, ({ tag }) => visit.sees(tag)),
          false,
        );
      });
    },
  })
  .pipe(Component.provide(GetCounts.layer));

export const Income = Html.component({
  name: "Income",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { income: { query: GetIncome, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { overview: own, report } = texts;
      const spans = [
        { span: "today", label: own.today },
        { span: "month", label: own.month },
        { span: "year", label: own.year },
      ] as const;
      return Loaded(h, words, h.queries.income, ({ currencies, isConverted, total }) =>
        h.div.class("stack").children(
          h.ul.class("tiles").children(
            ...Array.map(spans, ({ label, span }) => {
              const { before, now } = total[span];
              return h.li.key(span).children(
                Tile(h, {
                  label,
                  value: format.money(now),
                  beside: Change(h, words, texts, { now: now.amount, before: before.amount }),
                }),
              );
            }),
          ),
          h.p.class("faint small").children(own.compared),
          isConverted && h.p.class("faint small").children(report.converted),
          isConverted &&
            Table(h, words, {
              rows: currencies,
              key: ({ month }) => month.now.currency.code,
              empty: { add: null },
              columns: [
                { name: report.column.currency, cell: ({ month }) => format.currency(month.now.currency.code) },
                ...Array.map(spans, ({ label, span }) => ({
                  name: label,
                  cell: (earned: Earned) => format.money(earned[span].now),
                  isNumber: true,
                  needsName: true,
                })),
              ],
            }),
          h.p(
            h.a
              .attr("href", StaffRoute.Report.href({ params: { name: "income" } }))
              .children(report.report.income.title),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide(GetIncome.layer));

/** What the payment providers hold, as they told it lately, with the way to more of it. */
export const Held = Html.component({
  name: "Held",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { balances: { query: ListBalances, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const own = texts.billing.balances;
      const more = StaffRoute.Balances.href();
      return Loaded(h, words, h.queries.balances, (all) =>
        h.div.class("stack").children(
          h.ul.class("tiles").children(
            ...Array.flatMap(all, (told) =>
              told._tag === "Untold"
                ? []
                : Array.map(told.balances, ({ total }) =>
                    h.li.key(`${told.gateway} ${total.currency.code}`).children(
                      Tile(h, {
                        label: moduleName(told.gateway, words.naming),
                        value: format.money(total),
                        href: more,
                      }),
                    ),
                  ),
            ),
          ),
          ...Array.flatMap(all, (told) =>
            told._tag === "Untold"
              ? [
                  h.p
                    .key(told.gateway)
                    .children(h.strong(moduleName(told.gateway, words.naming)), " ", own.untold(told.problem)),
                ]
              : [],
          ),
          Array.isReadonlyArrayEmpty(all) && h.p.class("faint").children(own.none),
          h.p(h.a.attr("href", more).children(texts.titles.Balances)),
        ),
      );
    },
  })
  .pipe(Component.provide(ListBalances.layer));
