/** The invoices of the account, with what is still to be paid. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Day, Pager } from "#components/Show";
import { HoldBadge, InvoiceBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { type InvoiceEntry, IssuedStatus } from "#domain/Invoices";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListInvoices extends UiHttpApi.QueryService<ListInvoices>()("customer/ListInvoices", {
  ...queries,
  group: "billing",
  endpoint: "invoices",
}) {}

const isPayable = ({ hold, status }: InvoiceEntry) => status === "unpaid" && hold !== "Payment";

export const Invoices = Html.component({
  name: "Invoices",
  props: Schema.Struct({ route: CustomerRoute.subset(["Invoices"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { invoices: { query: ListInvoices, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { document, vocabulary } = words.messages;
      const { invoices: own } = texts.billing;
      const { before, ...search } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.Invoices },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Filter(
              h,
              FilterChoice({
                label: own.status,
                name: "status",
                value: search.status,
                options: Array.map(IssuedStatus.literals, (value) => ({
                  value,
                  label: vocabulary.invoiceStatus[value],
                })),
              }),
            ),
            Loaded(h, words, h.queries.invoices, (invoices) =>
              h.div.class("stack").children(
                visit.site.jointPayments &&
                  Array.filter(invoices.entries, isPayable).length > 1 &&
                  h.div(
                    LinkButton(h, {
                      label: own.together,
                      href: CustomerRoute.GatherInvoices.href(),
                      color: "outlined",
                    }),
                  ),
                Table(h, words, {
                  rows: invoices.entries,
                  key: ({ id }) => id,
                  empty: { text: search.status === undefined ? own.empty : own.none, add: null },
                  columns: [
                    {
                      name: own.invoice,
                      cell: ({ id, isProforma, number }) =>
                        h.div
                          .class("row")
                          .children(
                            h.a.attr("href", CustomerRoute.Invoice.href({ params: { id } })).children(number),
                            isProforma && Badge(h, "quiet", vocabulary.documentKind.proforma),
                          ),
                    },
                    {
                      name: own.status,
                      cell: ({ hold, status }) =>
                        hold === null ? InvoiceBadge(h, words, status) : HoldBadge(h, words, hold),
                    },
                    { name: document.invoicedOn, needsName: true, cell: ({ issuedOn }) => Day(h, words, issuedOn) },
                    { name: document.dueOn, needsName: true, cell: ({ dueOn }) => Day(h, words, dueOn) },
                    { name: document.total, cell: ({ total }) => words.format.money(total), isNumber: true },
                    {
                      name: null,
                      cell: (invoice) =>
                        isPayable(invoice) &&
                        h.a.attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } })).children(own.pay),
                    },
                  ],
                }),
                Pager(h, words, before, nextOf(invoices), (more) =>
                  CustomerRoute.Invoices.href({ search: { ...search, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListInvoices.layer));
