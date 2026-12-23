/** All money that came in, and all that went back, with what it comes to. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterSpan, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Badge, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { Direction } from "#domain/Payments";
import { gatewayChoices, wayOf } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { ForWhom } from "../../ForWhom.ts";
import { CustomerLink, InvoiceLink } from "../../Links.ts";
import { List } from "../../List.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Several } from "../../Several.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListTransactions extends UiHttpApi.QueryService<ListTransactions>()("staff/ListTransactions", {
  ...queries,
  group: "staffBilling",
  endpoint: "transactions",
}) {}
class SumTransactions extends UiHttpApi.QueryService<SumTransactions>()("staff/SumTransactions", {
  ...queries,
  group: "staffBilling",
  endpoint: "transactionSums",
}) {}

export const Transactions = Html.component({
  name: "Transactions",
  props: Schema.Struct({ route: StaffRoute.subset(["Transactions"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    transactions: {
      query: ListTransactions,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["edit"]) }),
    },
    sums: {
      query: SumTransactions,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["before", "edit"]) }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document } = messages;
      const { billing, titles } = texts;
      const own = billing.transactions;
      const { before, edit, ...filter } = h.props.route.search;

      /** What all of them come to, on every page of the list. Money of two currencies is never added. */
      const sums = () =>
        Loaded(h, words, h.queries.sums, (all) => {
          if (!Array.isReadonlyArrayNonEmpty(all)) return h.section.attr("hidden", "");
          return Part(
            h,
            { title: own.sums },
            Table(h, words, {
              rows: all,
              key: ({ received }) => received.currency.code,
              columns: [
                { name: billing.balances.currency, cell: ({ received }) => received.currency.code },
                {
                  name: own.directions.in,
                  isNumber: true,
                  needsName: true,
                  cell: ({ received }) => format.money(received),
                },
                { name: own.fees, isNumber: true, needsName: true, cell: ({ fees }) => format.money(fees) },
                {
                  name: own.directions.out,
                  isNumber: true,
                  needsName: true,
                  cell: ({ paidOut }) => format.money(paidOut),
                },
              ],
            }),
          );
        });

      return Page(h, {
        props: { title: titles.Transactions },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, {
                  props: {
                    label: titles.NewTransaction,
                    look: "primary",
                    needs: "billing.change",
                    href:
                      filter.customerId === undefined
                        ? StaffRoute.Transactions.href({ search: { ...filter, edit: "new" } })
                        : StaffRoute.NewTransaction.href({ params: { id: filter.customerId } }),
                  },
                }),
              ],
            }),
            ForWhom(h, { props: { of: "NewTransaction", isOpen: edit === "new" } }),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: filter.search }),
              FilterSpan({
                label: common.spans.label,
                from: { name: "from", value: filter.from },
                until: { name: "until", value: filter.until },
              }),
              FilterChoice({
                label: document.method,
                name: "gateway",
                value: filter.gateway,
                options: gatewayChoices(words.naming),
              }),
              FilterChoice({
                label: own.direction,
                name: "direction",
                value: filter.direction,
                options: Array.map(Direction.literals, (value) => ({ value, label: own.directions[value] })),
              }),
            ),
            Selection(h, texts, [filter.customerId, filter.invoiceId], StaffRoute.Transactions.href()),
            Loaded(h, words, h.queries.transactions, (transactions) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  texts,
                  { rows: transactions.entries, name: ({ reference }) => reference, actions: false },
                  List(h, words, texts, {
                    label: titles.Transactions,
                    rows: transactions.entries,
                    name: ({ paidOn }) => format.day(paidOn),
                    href: ({ id }) => StaffRoute.Transaction.href({ params: { id } }),
                    empty: Array.isReadonlyArrayEmpty(Struct.keys(filter)) ? common.nothing : common.notFound,
                    first: { name: document.day },
                    columns: [
                      { name: titles.Customer, cell: (row, { customer }) => CustomerLink(row, words, visit, customer) },
                      {
                        name: titles.Invoices,
                        cell: (row, { invoices }) =>
                          Array.isReadonlyArrayEmpty(invoices)
                            ? null
                            : row.div(
                                ...Array.map(invoices, (invoice) => row.div(InvoiceLink(row, words, visit, invoice))),
                              ),
                      },
                      { name: document.method, cell: (_, transaction) => wayOf(transaction, messages, words.naming) },
                      {
                        name: document.reference,
                        cell: (row, { isStruck, note, reference }) =>
                          row.div(
                            row.div
                              .class("row")
                              .children(reference, isStruck && Badge(row, "quiet", billing.money.struck)),
                            note !== "" && row.div.class("faint small").children(note),
                          ),
                      },
                      {
                        name: billing.fee,
                        needsName: true,
                        isNumber: true,
                        cell: (_, { fee }) => (fee.amount === 0 ? null : format.money(fee)),
                      },
                      {
                        name: document.amount,
                        isNumber: true,
                        isBeside: true,
                        cell: (_, { amount }) => format.money(amount),
                      },
                    ],
                  }),
                ),
                Pager(h, words, before, nextOf(transactions), (more) =>
                  StaffRoute.Transactions.href({ search: { ...filter, ...more } }),
                ),
                sums(),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTransactions.layer, SumTransactions.layer]));
