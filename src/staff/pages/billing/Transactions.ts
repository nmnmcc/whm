/** All money that came in, and all that went back. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterKept, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { wayOf } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { CustomerLink, InvoiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListTransactions extends UiHttpApi.QueryService<ListTransactions>()("staff/ListTransactions", {
  ...queries,
  group: "staffBilling",
  endpoint: "transactions",
}) {}

export const Transactions = Html.component({
  name: "Transactions",
  props: Schema.Struct({ route: StaffRoute.subset(["Transactions"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { transactions: { query: ListTransactions, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { document } = messages;
      const { billing, titles } = texts;
      const { search } = h.props.route;

      return Page(h, {
        props: { title: titles.Transactions },
        view: (page) =>
          h.section.class("stack").children(
            h.div.class("row-apart").children(
              page.title(h.h1),
              search.customerId !== undefined &&
                h.a
                  .class("button button-primary")
                  .attr("href", StaffRoute.NewTransaction.href({ params: { id: search.customerId } }))
                  .children(titles.NewTransaction),
            ),
            Filter(
              h,
              words,
              StaffRoute.Transactions.href(),
              FilterText(h, { label: billing.transactions.search, name: "search", value: search.search }),
              FilterKept(h, "customerId", search.customerId),
              FilterKept(h, "invoiceId", search.invoiceId),
            ),
            Selection(h, texts, [search.customerId, search.invoiceId], StaffRoute.Transactions.href()),
            Loaded(h, words, h.queries.transactions, (transactions) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: transactions.entries,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: document.day,
                      cell: ({ id, paidOn }) =>
                        h.a.attr("href", StaffRoute.Transaction.href({ params: { id } })).children(format.day(paidOn)),
                    },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, visit, customer) },
                    {
                      name: titles.Invoices,
                      cell: ({ invoices }) =>
                        Array.isReadonlyArrayNonEmpty(invoices) &&
                        h.div(...Array.map(invoices, (invoice) => h.div(InvoiceLink(h, words, visit, invoice)))),
                    },
                    {
                      name: document.method,
                      cell: (transaction) => wayOf(transaction, messages),
                    },
                    {
                      name: document.reference,
                      cell: ({ isStruck, note, reference }) =>
                        h.div(
                          h.div.class("row").children(reference, isStruck && Badge(h, "quiet", billing.money.struck)),
                          note !== "" && h.div.class("faint small").children(note),
                        ),
                    },
                    {
                      name: billing.fee,
                      needsName: true,
                      isNumber: true,
                      cell: ({ fee }) => (fee.amount === 0 ? null : format.money(fee)),
                    },
                    { name: document.amount, isNumber: true, cell: ({ amount }) => format.money(amount) },
                  ],
                }),
                Pager(h, words, search.before, nextOf(transactions), (more) =>
                  StaffRoute.Transactions.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListTransactions.layer));
