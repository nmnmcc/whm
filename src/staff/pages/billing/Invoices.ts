/** The invoices of all customers. Those that are overdue are one step away. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterDay, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Badge, Day, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { HoldKind } from "#domain/Hold";
import type { CustomerId } from "#domain/Ids";
import { InvoiceStatus } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { ForWhom } from "../../ForWhom.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { InvoiceState } from "./InvoiceState.ts";

class ListInvoices extends UiHttpApi.QueryService<ListInvoices>()("staff/ListInvoices", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoices",
}) {}

export const Invoices = Html.component({
  name: "Invoices",
  props: Schema.Struct({ route: StaffRoute.subset(["Invoices"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    invoices: { query: ListInvoices, args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["edit"]) }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { document, vocabulary } = messages;
      const { billing, sales, titles } = texts;
      const own = billing.invoices;
      const { edit, ...search } = h.props.route.search;

      const showsOverdue = search.status === "unpaid" && search.dueBefore === today;
      const showsAll = search.status === undefined && search.dueBefore === undefined;
      // What is asked for besides the state stays when one goes from one to the other.
      const others = Struct.omit(search, ["before", "dueBefore", "status"]);
      /** What can be done with the invoices of one customer, which are chosen there. */
      const forCustomer = (id: CustomerId) =>
        h.div.class("row").children(
          LinkButton(h, {
            label: titles.MergeInvoices,
            href: StaffRoute.MergeInvoices.href({ params: { id } }),
            color: "outlined",
          }),
          LinkButton(h, {
            label: titles.GatherInvoices,
            href: StaffRoute.GatherInvoices.href({ params: { id } }),
            color: "outlined",
          }),
        );
      const tab = (label: string, isOpen: boolean, chosen: typeof search) =>
        h.a
          .key(label)
          .attr("href", StaffRoute.Invoices.href({ search: chosen }))
          .attr("aria-current", isOpen ? "page" : undefined)
          .children(label);

      return Page(h, {
        props: { title: titles.Invoices },
        view: (page) =>
          h.section.class("stack").children(
            search.customerId === undefined
              ? Head(h, {
                  title: page.title(h.h1),
                  actions: [
                    LinkButton(h, {
                      label: billing.manyAsPdf,
                      icon: "picture_as_pdf",
                      color: "outlined",
                      href: StaffRoute.InvoicesFile.href({ search: Struct.pick(search, ["status"]) }),
                    }),
                    Opening(h, {
                      props: {
                        label: titles.NewInvoice,
                        href: StaffRoute.Invoices.href({ search: { ...search, edit: "new" } }),
                        look: "primary",
                        icon: "add",
                      },
                    }),
                  ],
                })
              : Heading(h, page.title(h.h1), {
                  label: titles.NewInvoice,
                  href: StaffRoute.NewInvoice.href({ params: { id: search.customerId } }),
                }),
            ForWhom(h, { props: { of: "NewInvoice", isOpen: edit === "new" } }),
            search.customerId !== undefined && forCustomer(search.customerId),
            h.nav
              .class("tabs")
              .attr("aria-label", titles.Invoices)
              .children(
                tab(own.all, showsAll, others),
                tab(billing.overdue, showsOverdue, { ...others, status: "unpaid", dueBefore: today }),
              ),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: search.search }),
              FilterChoice({
                label: sales.state,
                name: "status",
                value: search.status,
                options: Array.map(InvoiceStatus.literals, (value) => ({
                  value,
                  label: vocabulary.invoiceStatus[value],
                })),
              }),
              FilterChoice({
                label: own.hold,
                name: "hold",
                value: search.hold,
                options: Array.map(HoldKind.literals, (value) => ({ value, label: vocabulary.hold[value] })),
              }),
              FilterDay({ label: own.dueBefore, name: "dueBefore", value: search.dueBefore }),
            ),
            Selection(h, texts, [search.customerId], StaffRoute.Invoices.href()),
            Loaded(h, words, h.queries.invoices, (invoices) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: invoices.entries,
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    {
                      name: titles.Invoice,
                      cell: ({ id, isProforma, number }) =>
                        h.div
                          .class("row")
                          .children(
                            h.a.attr("href", StaffRoute.Invoice.href({ params: { id } })).children(number ?? own.draft),
                            isProforma && Badge(h, "quiet", vocabulary.documentKind.proforma),
                          ),
                    },
                    {
                      name: sales.state,
                      cell: (invoice) => InvoiceState(h, words, texts, invoice),
                    },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                    { name: document.invoicedOn, needsName: true, cell: ({ issuedOn }) => Day(h, words, issuedOn) },
                    { name: document.dueOn, needsName: true, cell: ({ dueOn }) => Day(h, words, dueOn) },
                    { name: document.total, isNumber: true, cell: ({ total }) => format.money(total) },
                    {
                      name: document.balance,
                      needsName: true,
                      isNumber: true,
                      cell: ({ balance }) => (balance.amount === 0 ? null : format.money(balance)),
                    },
                  ],
                }),
                Pager(h, words, search.before, nextOf(invoices), (more) =>
                  StaffRoute.Invoices.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListInvoices.layer));
