/** A credit note or debit note: what is on it, what it changed about its invoice, and where that went what it took back. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DownloadButton } from "#components/Button";
import { ElectronicButtons } from "#components/Electronic";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Day } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { isReceived } from "#domain/Electronic";
import { destinationName } from "#localization/Cells";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CorrectionState } from "./CorrectionState.ts";

class GetCorrection extends UiHttpApi.QueryService<GetCorrection>()("customer/GetCorrection", {
  ...queries,
  group: "billing",
  endpoint: "correction",
}) {}

export const Correction = Html.component({
  name: "Correction",
  props: Schema.Struct({ route: CustomerRoute.subset(["Correction"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { correction: { query: GetCorrection, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, naming } = words;
      const { document, vocabulary } = messages;
      const { corrections: own, invoice: ofInvoice, invoices } = texts.billing;
      return LoadedPage(h, words, h.queries.correction, (note) => {
        const { amount, destination, einvoice, id, invoice, issuedOn, kind, lines, number, reason } = note;
        const { currency } = amount;
        const money = (value: Amount.Amount) => format.money({ amount: value, currency });
        const rows = Array.map(lines, (line, index) => ({ ...line, index }));
        const sums = [
          ...(Array.isReadonlyArrayEmpty(note.taxes) ? [] : [{ name: document.net, ...note.subtotal }]),
          ...Array.map(note.taxes, ({ name, rate, ...change }) => ({
            name: `${name} ${format.rate(rate)}`,
            ...change,
          })),
          { name: document.total, ...note.total },
        ];
        return Page(h, {
          props: { title: document.numbered(vocabulary.documentKind[kind], number), isPrivate: true },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: CorrectionState(h, words, texts, note),
                actions: [
                  DownloadButton(h, visit.site, {
                    label: ofInvoice.pdf,
                    path: addresses.documents.correction({ params: { id } }),
                  }),
                  ...(isReceived(einvoice)
                    ? ElectronicButtons(h, words, visit.site, (syntax) =>
                        addresses.documents.correctionXml({ params: { id, syntax } }),
                      )
                    : []),
                ],
              }),
              Figures(h, [
                [document.issuedOn, Day(h, words, issuedOn)],
                [
                  invoices.invoice,
                  invoice === null
                    ? null
                    : h.a
                        .attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } }))
                        .children(invoice.number),
                ],
                [own.reason, reason],
                [own.destination, destination === null ? null : destinationName(words, naming, destination)],
                [document.amount, format.money(amount)],
              ]),
              Part(
                h,
                { title: texts.billing.owed.contents },
                Table(h, words, {
                  rows,
                  key: ({ index }) => `${index}`,
                  empty: { add: null },
                  columns: [
                    { name: document.description, cell: ({ description }) => description },
                    { name: document.amount, cell: (line) => money(line.amount), isNumber: true },
                  ],
                }),
              ),
              Part(
                h,
                { title: ofInvoice.title(invoice?.number ?? "") },
                Table(h, words, {
                  rows: sums,
                  key: ({ name }) => name,
                  empty: { add: null },
                  columns: [
                    { name: own.part, cell: ({ name }) => name },
                    { name: own.was, cell: ({ was }) => money(was), isNumber: true },
                    { name: own.change, cell: ({ now, was }) => money(Amount.subtract(now, was)), isNumber: true },
                    { name: own.now, cell: ({ now }) => money(now), isNumber: true },
                  ],
                }),
              ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(GetCorrection.layer));
