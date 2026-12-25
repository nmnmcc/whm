/** What an account comes to: its invoices by standing, its money, and how many of its records are still going. */
import { Schema } from "effect";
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
      return Loaded(h, words, h.queries.totals, (totals) => {
        const going = ({ all, going: current }: { readonly going: number; readonly all: number }) =>
          [format.count(current), format.count(all)] as const;
        return h.section.class("stack").children(
          h.h2(own.title),
          h.div.class("columns columns-l").children(
            Table(h, words, {
              rows: totals.invoices,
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
              [own.received, format.money(totals.received)],
              [own.refunded, format.money(totals.refunded)],
              [own.fees, format.money(totals.fees)],
              [own.net, h.strong(format.money(totals.net))],
              [titles.Services, own.live(...going(totals.services))],
              [titles.Domains, own.live(...going(totals.domains))],
              [titles.Quotes, own.open(...going(totals.quotes))],
              [titles.Tickets, own.open(...going(totals.tickets))],
              [own.months, format.number(totals.months)],
            ]),
          ),
        );
      });
    },
  })
  .pipe(Component.provide(GetTotals.layer));
