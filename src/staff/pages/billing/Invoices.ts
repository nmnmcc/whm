/** The invoices of all customers, with what is owed and what was paid above them. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterDay, FilterOrder, FilterSpan, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Status, Day, Pager } from "#components/Show";
import { Words } from "#components/Words";
import { HoldKind } from "#domain/Hold";
import type { CustomerId } from "#domain/Ids";
import { comingDays, InvoiceFigure, InvoiceOrder, type StaffInvoiceEntry } from "#domain/Invoices";
import { InvoiceStatus } from "#domain/Vocabulary";
import { gatewayChoices } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { ForWhom } from "../../ForWhom.ts";
import { List } from "../../List.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Several } from "../../Several.ts";
import { Texts } from "../../Texts.ts";
import { Tile } from "../../Tile.ts";
import { Visit } from "../../Visit.ts";
import { InvoiceState } from "./InvoiceState.ts";
import { InvoicesActions } from "./ManyInvoices.ts";

class ListInvoices extends UiHttpApi.QueryService<ListInvoices>()("staff/ListInvoices", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoices",
}) {}
class TallyInvoices extends UiHttpApi.QueryService<TallyInvoices>()("staff/TallyInvoices", {
  ...queries,
  group: "staffBilling",
  endpoint: "invoiceTallies",
}) {}

export const Invoices = Html.component({
  name: "Invoices",
  props: Schema.Struct({ route: StaffRoute.subset(["Invoices"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    invoices: {
      query: ListInvoices,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["edit", "form"]) }),
    },
    tallies: {
      query: TallyInvoices,
      args: ({ props: { route } }) => ({
        query: Struct.omit(route.search, ["before", "currency", "edit", "form", "order", "status"]),
      }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document, vocabulary } = messages;
      const { billing, sales, titles } = texts;
      const own = billing.invoices;
      const { before, edit, form: _, ...filter } = h.props.route.search;
      const mayChange = visit.may("billing.change");
      const figures = {
        overdue: billing.overdue,
        upcoming: own.upcoming(format.number(comingDays)),
        paid_this_month: own.paidThisMonth,
      };

      /** What can be done with the invoices of one customer, which are chosen there. */
      const forCustomer = (id: CustomerId) =>
        h.div.class("row").children(
          Opening(h, {
            key: "merge",
            props: { label: titles.MergeInvoices, href: StaffRoute.MergeInvoices.href({ params: { id } }) },
          }),
          Opening(h, {
            key: "gather",
            props: { label: titles.GatherInvoices, href: StaffRoute.GatherInvoices.href({ params: { id } }) },
          }),
        );

      /** What is late, what comes next and what was paid, in each currency. A press shows just these, and another one all again. */
      const tiles = () =>
        Loaded(h, words, h.queries.tallies, (tallies) =>
          h.ul
            .class("tiles")
            .attr("hidden", Array.isReadonlyArrayEmpty(tallies) ? "" : undefined)
            .children(
              ...Array.map(tallies, ({ count, figure, sum }) => {
                const { code } = sum.currency;
                const isOpen = filter.status === figure && filter.currency === code;
                return h.li.key(`${figure}-${code}`).children(
                  Tile(h, {
                    label: figures[figure],
                    value: format.money(sum),
                    beside: h.span.class("faint small").children(own.count(format.count(count))),
                    isWaiting: figure === "overdue",
                    isOpen,
                    href: StaffRoute.Invoices.href({
                      search: {
                        ...Struct.omit(filter, ["status", "currency"]),
                        ...(isOpen ? {} : { status: figure, currency: code }),
                      },
                    }),
                  }),
                );
              }),
            ),
        );

      const sorting = InvoiceOrder.sorting(h.props.route.search);
      const nameOf = ({ number }: StaffInvoiceEntry) => number ?? own.draft;

      return Page(h, {
        props: { title: titles.Invoices },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, {
                  props: {
                    label: titles.NewInvoice,
                    look: "main",
                    needs: "billing.change",
                    href:
                      filter.customerId === undefined
                        ? StaffRoute.Invoices.href({ search: { ...filter, edit: "new" } })
                        : StaffRoute.NewInvoice.href({ params: { id: filter.customerId } }),
                  },
                }),
                LinkButton(h, {
                  label: billing.manyAsPdf,
                  href: StaffRoute.InvoicesFile.href({
                    search: {
                      ...(filter.issuedFrom === undefined ? {} : { from: filter.issuedFrom }),
                      ...(filter.issuedUntil === undefined ? {} : { until: filter.issuedUntil }),
                      ...(filter.gateway === undefined ? {} : { gateway: filter.gateway }),
                    },
                  }),
                }),
              ],
            }),
            ForWhom(h, { props: { of: "NewInvoice", isOpen: edit === "new" } }),
            filter.customerId !== undefined && mayChange && forCustomer(filter.customerId),
            tiles(),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: filter.search }),
              FilterChoice({
                label: sales.state,
                name: "status",
                value: filter.status,
                options: [
                  ...Array.map(InvoiceFigure.literals, (value) => ({ value, label: figures[value] })),
                  ...Array.map(InvoiceStatus.literals, (value) => ({ value, label: vocabulary.invoiceStatus[value] })),
                ],
              }),
              FilterSpan({
                label: document.invoicedOn,
                from: { name: "issuedFrom", value: filter.issuedFrom },
                until: { name: "issuedUntil", value: filter.issuedUntil },
              }),
              FilterDay({ label: own.dueBefore, name: "dueBefore", value: filter.dueBefore }),
              FilterChoice({
                label: document.method,
                name: "gateway",
                value: filter.gateway,
                options: gatewayChoices(words.naming),
              }),
              visit.site.currencies.length > 1 &&
                FilterChoice({
                  label: billing.balances.currency,
                  name: "currency",
                  value: filter.currency,
                  options: Array.map(visit.site.currencies, ({ code }) => ({ value: code, label: code })),
                }),
              FilterChoice({
                label: own.hold,
                name: "hold",
                value: filter.hold,
                options: Array.map(HoldKind.literals, (value) => ({ value, label: vocabulary.hold[value] })),
              }),
              FilterOrder(sorting, {
                number: titles.Invoice,
                issuedOn: document.invoicedOn,
                dueOn: document.dueOn,
                total: document.total,
                balance: document.balance,
              }),
            ),
            Selection(h, texts, [filter.customerId], StaffRoute.Invoices.href()),
            Loaded(h, words, h.queries.invoices, ({ entries, next }) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  texts,
                  {
                    rows: entries,
                    name: nameOf,
                    actions: (chosen) => [
                      Array.isReadonlyArrayNonEmpty(chosen) &&
                        InvoicesActions(h, { props: { route: h.props.route, chosen } }),
                    ],
                  },
                  List(h, words, texts, {
                    label: titles.Invoices,
                    rows: entries,
                    name: nameOf,
                    href: ({ id }) => StaffRoute.Invoice.href({ params: { id } }),
                    sorting,
                    empty: Array.isReadonlyArrayEmpty(Struct.keys(Struct.omit(filter, ["order"])))
                      ? common.nothing
                      : common.notFound,
                    first: { name: titles.Invoice, by: "number" },
                    about: (row, { isProforma }) => [
                      isProforma ? Status(row, "quiet", vocabulary.documentKind.proforma) : null,
                    ],
                    columns: [
                      { name: titles.Customer, cell: (_row, { customer }) => customer.name },
                      {
                        name: document.invoicedOn,
                        by: "issuedOn",
                        cell: (row, { issuedOn }) => Day(row, words, issuedOn),
                      },
                      {
                        name: document.dueOn,
                        by: "dueOn",
                        cell: (row, { dueOn }) => Day(row, words, dueOn),
                      },
                      {
                        name: sales.state,
                        cell: (row, entry) => InvoiceState(row, words, texts, entry),
                      },
                      {
                        name: document.total,
                        by: "total",
                        isNumber: true,
                        cell: (_row, { total }) => format.money(total),
                        isSaid: ({ balance, total }) => balance.amount === total.amount,
                      },
                      {
                        name: document.balance,
                        by: "balance",
                        isNumber: true,
                        cell: (_row, { balance }) => (balance.amount === 0 ? null : format.money(balance)),
                      },
                    ],
                  }),
                ),
                Pager(h, words, before, next ?? undefined, (more) =>
                  StaffRoute.Invoices.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListInvoices.layer, TallyInvoices.layer]));
