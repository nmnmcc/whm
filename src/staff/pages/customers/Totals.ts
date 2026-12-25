/** What an account comes to: its invoices by standing, its money, and how many of its records are still going. */
import { Array, Number, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Facts } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { InvoiceStanding } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

export class GetTotals extends UiHttpApi.QueryService<GetTotals>()("staff/GetCustomerTotals", {
  ...queries,
  group: "customers",
  endpoint: "totals",
}) {}

/** Asked only once, as the account is gone when it has given all away. */
class CountHoldings extends UiHttpApi.QueryService<CountHoldings>()("staff/CountHoldings", {
  ...queries,
  tags: [],
  group: "customers",
  endpoint: "totals",
}) {}

/** How much an account has, for whoever is about to give all of it to another. */
export const Holding = Html.component({
  name: "Holding",
  props: Schema.Struct({ id: CustomerId, title: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { totals: { query: CountHoldings, args: ({ props }) => ({ params: { id: props.id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { titles } = texts;
      return Loaded(h, words, h.queries.totals, ({ domains, money, services, tickets }) => {
        const all = (going: { readonly all: number } | undefined) =>
          going === undefined ? null : format.number(going.all);
        const invoices = Array.map(money?.invoices ?? [], ({ count }) => count);
        return h.section.class("stack").children(
          h.h3(h.props.title),
          Facts(h, [
            [titles.Services, all(services)],
            [titles.Domains, all(domains)],
            [titles.Invoices, money === undefined ? null : format.number(Number.sumAll(invoices))],
            [texts.customers.totals.received, money === undefined ? null : format.money(money.received)],
            [titles.Quotes, all(money?.quotes)],
            [titles.Tickets, all(tickets)],
          ]),
        );
      });
    },
  })
  .pipe(Component.provide(CountHoldings.layer));

/** The standings that are a status of their own, and so a filter of the list of invoices. */
const statusOf = (standing: InvoiceStanding) => (standing === "open" || standing === "overdue" ? undefined : standing);

export const Totals = Html.component({
  name: "Totals",
  props: Schema.Struct({ id: CustomerId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { totals: { query: GetTotals, args: ({ props }) => ({ params: { id: props.id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const own = texts.customers.totals;
      const { titles } = texts;
      const { id } = h.props;
      return Loaded(h, words, h.queries.totals, ({ domains, money, months, services, tickets }) => {
        const said = (of: typeof services, inWords: typeof own.open) =>
          of === undefined ? null : inWords(format.count(of.going), format.count(of.all));
        const sums =
          money === undefined
            ? []
            : [
                [own.received, format.money(money.received)] as const,
                [own.refunded, format.money(money.refunded)] as const,
                [own.fees, format.money(money.fees)] as const,
                [own.net, h.strong(format.money(money.net))] as const,
              ];
        return h.section.class("stack").children(
          h.h2(own.title),
          h.div.class("columns columns-l").children(
            money !== undefined &&
              Table(h, words, {
                rows: money.invoices,
                key: ({ standing }) => standing,
                empty: { add: null },
                isFixed: true,
                columns: [
                  {
                    name: titles.Invoices,
                    cell: ({ count, standing }) => {
                      const status = statusOf(standing);
                      return status === undefined || count === 0 || !visit.sees("Invoices")
                        ? own.standing[standing]
                        : h.a
                            .attr("href", StaffRoute.Invoices.href({ search: { customerId: id, status } }))
                            .children(own.standing[standing]);
                    },
                  },
                  { name: own.count, cell: ({ count }) => format.number(count), isNumber: true },
                  { name: own.sum, cell: ({ sum }) => format.money(sum), isNumber: true },
                ],
              }),
            Facts(h, [
              ...sums,
              [titles.Services, said(services, own.live)],
              [titles.Domains, said(domains, own.live)],
              [titles.Quotes, said(money?.quotes, own.open)],
              [titles.Tickets, said(tickets, own.open)],
              [own.months, format.number(months)],
            ]),
          ),
        );
      });
    },
  })
  .pipe(Component.provide(GetTotals.layer));
