/**
 * The credit notes and debit notes to the invoices of all customers: who issued each, and what became of it. They are only
 * issued on the page of an invoice.
 */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { currencies } from "#components/Profile";
import { Head } from "#components/Record";
import { Day, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { CorrectionResult } from "#domain/Corrections";
import { addressIn } from "#domain/Site";
import { CorrectionKind } from "#domain/Vocabulary";

import { addresses, queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { SavedViews } from "../../SavedViews.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "staffBilling";

class ListCorrections extends UiHttpApi.QueryService<ListCorrections>()("staff/ListCorrections", {
  ...queries,
  group,
  endpoint: "corrections",
}) {}
class SumCorrections extends UiHttpApi.QueryService<SumCorrections>()("staff/SumCorrections", {
  ...queries,
  group,
  endpoint: "correctionSummary",
}) {}

export const Corrections = Html.component({
  name: "Corrections",
  props: Schema.Struct({ route: StaffRoute.subset(["Corrections"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    corrections: {
      query: ListCorrections,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["saving"]) }),
    },
    summary: {
      query: SumCorrections,
      args: ({ props: { route } }) => ({ query: Struct.pick(route.search, ["customerId"]) }),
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
      const { billing, setup, titles } = texts;
      const own = billing.corrections;
      const { before, saving, ...filter } = h.props.route.search;
      const summary = AsyncResult.value(h.queries.summary);
      const chosen = Struct.pick(filter, ["customerId"]);

      const view = (part: "all" | CorrectionKind) => ({
        label: part === "all" ? common.all : vocabulary.documentKind[part],
        count: Option.getOrUndefined(Option.map(summary, (found) => format.number(found[part]))),
        isCurrent: part === (filter.kind ?? "all"),
        href: StaffRoute.Corrections.href({ search: part === "all" ? chosen : { ...chosen, kind: part } }),
      });
      const { issuers, years } = Option.getOrElse(summary, () => ({ issuers: [], years: [] }));
      const parts = [
        FilterText({ label: own.search, name: "search", value: filter.search }),
        FilterChoice({
          label: common.payMethods.year,
          name: "year",
          value: filter.year,
          options: Array.map(years, (value) => ({ value, label: value })),
        }),
        FilterChoice({
          label: own.by,
          name: "issuer",
          value: filter.issuer,
          options: [
            { value: "system", label: vocabulary.actorKind.system },
            ...Array.map(issuers, ({ id, name }) => ({ value: id, label: name })),
          ],
        }),
        ...(visit.site.currencies.length > 1
          ? [
              FilterChoice({
                label: billing.balances.currency,
                name: "currency",
                value: filter.currency,
                options: currencies(words, visit.site.currencies),
              }),
            ]
          : []),
      ];

      const resultOf = CorrectionResult.match({
        Deducted: () => own.deducted,
        Cancelled: () => vocabulary.invoiceStatus.cancelled,
        Replaced: ({ by: { id, number } }) =>
          h.a
            .attr("href", StaffRoute.Invoice.href({ params: { id } }))
            .children(own.replaced(number ?? vocabulary.invoiceStatus.draft)),
        Credited: () => own.credited,
        Refunded: () => vocabulary.invoiceStatus.refunded,
        Paid: () => vocabulary.invoiceStatus.paid,
        Unpaid: () => vocabulary.invoiceStatus.unpaid,
      });

      return Page(h, {
        props: { title: titles.Corrections },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                LinkButton(h, {
                  label: texts.reports.exports.export,
                  icon: "download",
                  look: "side",
                  href: addressIn(visit.site, addresses.staffBilling.correctionFile({ query: filter })),
                }).attrs({ rel: "external", download: "" }),
              ],
            }),
            SavedViews(h, {
              props: {
                label: setup.numbers.document,
                tabs: Array.map(["all", ...CorrectionKind.literals] as const, view),
                list: "Corrections",
                asked: { _tag: "Corrections", filter },
                parts,
                saving,
              },
            }),
            Filter(h, ...parts),
            Selection(h, texts, [filter.customerId], StaffRoute.Corrections.href()),
            Loaded(h, words, h.queries.corrections, (corrections) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: corrections.entries,
                  key: ({ id }) => id,
                  empty: {
                    text: Array.isReadonlyArrayEmpty(Struct.keys(filter)) ? own.empty : common.notFound,
                    add: null,
                  },
                  columns: [
                    {
                      name: billing.quote.number,
                      cell: ({ id, number }) =>
                        h.a
                          .attrs({
                            href: addressIn(visit.site, addresses.staffDocuments.correction({ params: { id } })),
                            rel: "external",
                            download: "",
                          })
                          .children(number),
                    },
                    { name: setup.numbers.document, cell: ({ kind }) => vocabulary.documentKind[kind] },
                    {
                      name: titles.Invoice,
                      cell: ({ invoice: { id, number } }) =>
                        h.a.attr("href", StaffRoute.Invoice.href({ params: { id } })).children(number),
                    },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                    { name: document.issuedOn, cell: ({ issuedOn }) => Day(h, words, issuedOn) },
                    { name: own.reason, cell: ({ reason }) => reason },
                    { name: own.by, cell: ({ admin }) => admin ?? vocabulary.actorKind.system },
                    { name: own.result, cell: ({ result }) => resultOf(result) },
                    { name: document.amount, isNumber: true, cell: ({ amount }) => format.money(amount) },
                  ],
                }),
                Pager(h, words, before, nextOf(corrections), (more) =>
                  StaffRoute.Corrections.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListCorrections.layer, SumCorrections.layer]));
