/** What changed after the invoices of the account were issued: credit notes, debit notes, and money that went back. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DownloadButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Several } from "#components/Several";
import { Day, Empty, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import { type OwnCorrectionEntry, OwnCorrectionKind } from "#domain/Corrections";
import { CorrectionId } from "#domain/Ids";
import { correctionKindName, destinationName } from "#localization/Cells";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CorrectionState } from "./CorrectionState.ts";
import { InvoiceViews } from "./InvoiceViews.ts";

class ListCorrections extends UiHttpApi.QueryService<ListCorrections>()("customer/ListCorrections", {
  ...queries,
  group: "billing",
  endpoint: "corrections",
}) {}
class SumUpCorrections extends UiHttpApi.QueryService<SumUpCorrections>()("customer/SumUpCorrections", {
  ...queries,
  group: "billing",
  endpoint: "correctionSummary",
}) {}

/** A note has a page, and money that went back without one has none. */
const hrefOf = ({ id, kind }: OwnCorrectionEntry): string | null =>
  kind === "refund" ? null : CustomerRoute.Correction.href({ params: { id: CorrectionId.make(id) } });

export const Corrections = Html.component({
  name: "Corrections",
  props: Schema.Struct({ route: CustomerRoute.subset(["Corrections"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    corrections: { query: ListCorrections, args: ({ props }) => ({ query: props.route.search }) },
    summary: { query: SumUpCorrections, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, naming, today } = words;
      const { common, document } = messages;
      const { corrections: own, invoices } = texts.billing;
      const { before, ...selection } = h.props.route.search;
      const summary = AsyncResult.value(h.queries.summary);
      const year = CalendarDate.yearOf(today);
      const title = texts.titles.Corrections;
      return Page(h, {
        props: { title, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                DownloadButton(h, visit.site, {
                  label: texts.products.export,
                  path: addresses.billing.correctionsFile({ query: selection }),
                }),
              ],
            }),
            InvoiceViews(h, texts, "Corrections"),
            Option.isSome(summary) &&
              Figures(h, [
                [own.credited(year), format.money(summary.value.credited)],
                [own.added(year), format.money(summary.value.added)],
                [own.refunded(year), format.money(summary.value.refunded)],
              ]),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: selection.search }),
              FilterChoice({
                label: invoices.step,
                name: "kind",
                value: selection.kind,
                options: Array.map(OwnCorrectionKind.literals, (value) => ({
                  value,
                  label: correctionKindName(words, value),
                })),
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
            Loaded(h, words, h.queries.corrections, (corrections) =>
              Array.isReadonlyArrayEmpty(corrections.entries)
                ? Empty(h, {
                    text: Array.isReadonlyArrayEmpty(Struct.keys(selection)) ? own.empty : common.notFound,
                    add: null,
                  })
                : h.div.class("stack").children(
                    Several(
                      h,
                      words,
                      { rows: corrections.entries, name: ({ number }) => number, actions: false },
                      List(h, words, {
                        label: title,
                        rows: corrections.entries,
                        name: ({ number }) => number,
                        href: hrefOf,
                        first: { name: texts.billing.owed.number },
                        columns: [
                          { name: invoices.step, cell: (_, { kind }) => correctionKindName(words, kind) },
                          { name: document.day, cell: (within, { issuedOn }) => Day(within, words, issuedOn) },
                          {
                            name: invoices.invoice,
                            cell: (within, { invoice }) =>
                              invoice === null
                                ? null
                                : within.a
                                    .attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } }))
                                    .children(invoice.number),
                          },
                          { name: own.reason, cell: (_, { reason }) => reason },
                          {
                            name: own.destination,
                            cell: (_, { destination }) =>
                              destination === null ? null : destinationName(words, naming, destination),
                          },
                          {
                            name: invoices.status,
                            cell: (within, correction) => CorrectionState(within, words, texts, correction),
                          },
                          { name: document.amount, isNumber: true, cell: (_, { amount }) => format.money(amount) },
                        ],
                      }),
                    ),
                    Pager(h, words, before, nextOf(corrections), (more) =>
                      CustomerRoute.Corrections.href({ search: { ...selection, ...more } }),
                    ),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListCorrections.layer, SumUpCorrections.layer]));
