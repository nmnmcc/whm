/** The invoices of the account: what is owed, how each is paid, and what comes next by itself. */
import { Array, Option, Order, pipe, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Several } from "#components/Several";
import { Day, Empty, Pager, Status } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { IssuedStatus, type OwnInvoiceEntry } from "#domain/Invoices";
import { addressIn } from "#domain/Site";
import { paidWith } from "#localization/Cells";
import { purchasesName } from "#localization/Purchases";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Charged, methodName } from "./Charged.ts";
import { InvoiceViews } from "./InvoiceViews.ts";
import { GetOwed, isLate, isPayable, StandingOf } from "./Owed.ts";
import { PayInvoices } from "./PayInvoices.ts";
import { ScheduledTable } from "./Scheduled.ts";

class ListInvoices extends UiHttpApi.QueryService<ListInvoices>()("customer/ListInvoices", {
  ...queries,
  group: "billing",
  endpoint: "invoices",
}) {}
class SumUpInvoices extends UiHttpApi.QueryService<SumUpInvoices>()("customer/SumUpInvoices", {
  ...queries,
  group: "billing",
  endpoint: "invoiceSummary",
}) {}
class ListScheduled extends UiHttpApi.QueryService<ListScheduled>()("customer/ListScheduled", {
  ...queries,
  group: "billing",
  endpoint: "scheduled",
}) {}

const nameOf = ({ number }: OwnInvoiceEntry): string => number ?? "";

export const Invoices = Html.component({
  name: "Invoices",
  props: Schema.Struct({ route: CustomerRoute.subset(["Invoices"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    invoices: { query: ListInvoices, args: ({ props }) => ({ query: props.route.search }) },
    owed: { query: GetOwed, args: () => ({}) },
    summary: { query: SumUpInvoices, args: () => ({}) },
    scheduled: { query: ListScheduled, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { common, document, vocabulary } = messages;
      const { invoices: own, owed: open } = texts.billing;
      const { before, ...selection } = h.props.route.search;
      const { method } = common.payMethods;
      const owed = AsyncResult.value(h.queries.owed);
      const summary = AsyncResult.value(h.queries.summary);
      const scheduled = Option.getOrElse(AsyncResult.value(h.queries.scheduled), Array.empty);
      // Whoever looks at what is unpaid wants to know what comes of it, and everybody else how it was paid.
      const isOwed = selection.status === "unpaid";

      const figures = Option.map(Option.all({ owed, summary }), ({ owed: { balance, invoices }, summary: known }) => {
        const late = Array.countBy(invoices, (invoice) => isLate(words, invoice));
        const suspension = pipe(
          invoices,
          Array.flatMap(({ suspendsOn }) => (suspendsOn === null ? [] : [suspendsOn])),
          Array.sortBy(Order.String),
          Array.head,
          Option.getOrNull,
        );
        const next = Option.getOrNull(Array.findFirst(scheduled, ({ step }) => step !== "invoice"));
        const charged = known.method === null ? null : methodName(known.method);
        const credit = format.money(known.credit);
        return late > 0
          ? Figures(h, [
              [vocabulary.invoiceStatus.unpaid, format.money(balance)],
              [own.late, h.span.class("late").children(format.number(late))],
              [open.suspension, suspension === null ? null : Day(h, words, suspension)],
              [method, charged],
              [document.credit, credit],
            ])
          : Figures(h, [
              [vocabulary.invoiceStatus.unpaid, format.money(balance)],
              [next?.step === "charge" ? own.nextCharge : own.nextDue, next === null ? null : Day(h, words, next.day)],
              [method, charged],
              [document.credit, credit],
              [own.paidIn(String.slice(0, 4)(today)), format.money(known.paidThisYear)],
            ]);
      });

      return Page(h, {
        props: { title: texts.titles.Invoices, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Option.isSome(owed) && PayInvoices(h, { props: { invoices: owed.value.invoices, look: "main" } }),
                LinkButton(h, {
                  label: texts.products.export,
                  icon: "download",
                  href: addresses.billing.invoicesFile({ query: selection }),
                }).attrs({ rel: "external", download: "" }),
              ],
            }),
            InvoiceViews(h, texts, "Invoices"),
            Option.getOrNull(figures),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: selection.search }),
              FilterChoice({
                label: own.status,
                name: "status",
                value: selection.status,
                options: Array.map(IssuedStatus.literals, (value) => ({
                  value,
                  label: vocabulary.invoiceStatus[value],
                })),
              }),
              FilterChoice({
                label: texts.products.kinds.website,
                name: "site",
                value: selection.site,
                options: Option.match(summary, {
                  onNone: () => [],
                  onSome: ({ sites }) => Array.map(sites, (value) => ({ value, label: format.host(value) })),
                }),
              }),
              FilterChoice({
                label: common.payMethods.year,
                name: "year",
                value: selection.year,
                options: Option.match(summary, {
                  onNone: () => [],
                  onSome: ({ years }) => Array.map(years, (value) => ({ value, label: value })),
                }),
              }),
            ),
            Loaded(h, words, h.queries.invoices, (invoices) =>
              Array.isReadonlyArrayEmpty(invoices.entries)
                ? Empty(h, {
                    text: Array.isReadonlyArrayNonEmpty(Struct.keys(Struct.omit(selection, ["status"])))
                      ? common.notFound
                      : isOwed
                        ? open.empty
                        : own.empty,
                    add: null,
                  })
                : h.div.class("stack").children(
                    Several(
                      h,
                      words,
                      {
                        rows: invoices.entries,
                        name: nameOf,
                        actions: (chosen) => [
                          LinkButton(h, {
                            label: own.download,
                            href: addressIn(
                              visit.site,
                              addresses.documents.invoices({
                                query: { invoices: Array.map(chosen, Struct.get("id")) },
                              }),
                            ),
                          }).attrs({ rel: "external", download: "" }),
                          PayInvoices(h, { props: { invoices: chosen } }),
                        ],
                      },
                      List(h, words, {
                        label: texts.titles.Invoices,
                        rows: invoices.entries,
                        name: nameOf,
                        href: ({ id }) => CustomerRoute.Invoice.href({ params: { id } }),
                        first: { name: own.invoice },
                        about: (within, { isProforma }) => [
                          isProforma ? Status(within, "quiet", vocabulary.documentKind.proforma) : null,
                        ],
                        columns: [
                          { name: document.invoicedOn, cell: (within, { issuedOn }) => Day(within, words, issuedOn) },
                          {
                            name: document.dueOn,
                            cell: (within, invoice) =>
                              within.span
                                .class(isLate(words, invoice) && "late")
                                .children(Day(within, words, invoice.dueOn)),
                          },
                          { name: open.contents, cell: (_, { about }) => purchasesName(words, about) },
                          !isOwed && {
                            name: method,
                            cell: (within, invoice) =>
                              invoice.charge === null
                                ? paidWith(words, words.naming, invoice)
                                : Charged(within, words, invoice.charge.method, invoice.charge.day),
                          },
                          {
                            name: own.status,
                            cell: (within, invoice) => StandingOf(within, words, texts, invoice),
                          },
                          isOwed && {
                            name: open.suspension,
                            cell: (within, { suspendsOn }) =>
                              suspendsOn === null ? null : Day(within, words, suspendsOn),
                          },
                          { name: document.amount, isNumber: true, cell: (_, { total }) => format.money(total) },
                        ],
                        next: (invoice) =>
                          isPayable(invoice)
                            ? { label: own.pay, href: CustomerRoute.Invoice.href({ params: { id: invoice.id } }) }
                            : null,
                      }),
                    ),
                    Pager(h, words, before, nextOf(invoices), (more) =>
                      CustomerRoute.Invoices.href({ search: { ...selection, ...more } }),
                    ),
                  ),
            ),
            Array.isReadonlyArrayNonEmpty(scheduled) &&
              Part(h, { title: own.scheduled }, ScheduledTable(h, words, texts, scheduled)),
          ),
      });
    },
  })
  .pipe(Component.provide([ListInvoices.layer, GetOwed.layer, SumUpInvoices.layer, ListScheduled.layer]));
