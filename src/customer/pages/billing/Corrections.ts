/** The credit notes and debit notes to the invoices of the account. */
import { Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Day, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { addressIn } from "#domain/Site";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { InvoiceViews } from "./InvoiceViews.ts";

class ListCorrections extends UiHttpApi.QueryService<ListCorrections>()("customer/ListCorrections", {
  ...queries,
  group: "billing",
  endpoint: "corrections",
}) {}

export const Corrections = Html.component({
  name: "Corrections",
  props: Schema.Struct({ route: CustomerRoute.subset(["Corrections"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { corrections: { query: ListCorrections, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { document, vocabulary } = messages;
      const { corrections: own, invoices } = texts.billing;
      const { search } = h.props.route;
      return Page(h, {
        props: { title: texts.titles.Corrections },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1) }),
            InvoiceViews(h, texts, "Corrections"),
            Loaded(h, words, h.queries.corrections, (corrections) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: corrections.entries,
                  key: ({ id }) => id,
                  empty: { text: own.empty, add: null },
                  columns: [
                    {
                      name: document.description,
                      cell: ({ id, kind, number }) =>
                        h.a
                          .attrs({
                            href: addressIn(visit.site, addresses.documents.correction({ params: { id } })),
                            rel: "external",
                            download: "",
                          })
                          .children(document.numbered(vocabulary.documentKind[kind], number)),
                    },
                    {
                      name: invoices.invoice,
                      cell: ({ invoice: { id, number } }) =>
                        h.a.attr("href", CustomerRoute.Invoice.href({ params: { id } })).children(number),
                    },
                    { name: document.issuedOn, cell: ({ issuedOn }) => Day(h, words, issuedOn) },
                    { name: own.reason, cell: ({ reason }) => reason },
                    { name: document.amount, isNumber: true, cell: ({ total }) => format.money(total) },
                  ],
                }),
                Pager(h, words, search.before, nextOf(corrections), (more) =>
                  CustomerRoute.Corrections.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListCorrections.layer));
