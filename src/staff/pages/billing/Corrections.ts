/** The credit notes and debit notes to the invoices of all customers. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterKept, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { addressIn } from "#domain/Site";
import { CorrectionKind } from "#domain/Vocabulary";

import { addresses, queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListCorrections extends UiHttpApi.QueryService<ListCorrections>()("staff/ListCorrections", {
  ...queries,
  group: "staffBilling",
  endpoint: "corrections",
}) {}

export const Corrections = Html.component({
  name: "Corrections",
  props: Schema.Struct({ route: StaffRoute.subset(["Corrections"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { corrections: { query: ListCorrections, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { document, vocabulary } = messages;
      const { billing, setup, titles } = texts;
      const own = billing.corrections;
      const { search } = h.props.route;

      return Page(h, {
        props: { title: titles.Corrections },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Filter(
              h,
              words,
              StaffRoute.Corrections.href(),
              FilterText(h, { label: own.search, name: "search", value: search.search }),
              FilterChoice(h, words, {
                label: setup.numbers.document,
                name: "kind",
                value: search.kind,
                options: Array.map(CorrectionKind.literals, (value) => ({
                  value,
                  label: vocabulary.documentKind[value],
                })),
              }),
              FilterKept(h, "customerId", search.customerId),
            ),
            Selection(h, texts, [search.customerId], StaffRoute.Corrections.href()),
            Loaded(h, words, h.queries.corrections, (corrections) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: corrections.entries,
                  key: ({ id }) => id,
                  empty: own.empty,
                  columns: [
                    {
                      name: setup.numbers.document,
                      cell: ({ id, kind, number }) =>
                        h.a
                          .attrs({
                            href: addressIn(visit.site, addresses.staffDocuments.correction({ params: { id } })),
                            rel: "external",
                          })
                          .children(document.numbered(vocabulary.documentKind[kind], number)),
                    },
                    {
                      name: titles.Invoice,
                      cell: ({ invoice: { id, number } }) =>
                        h.a.attr("href", StaffRoute.Invoice.href({ params: { id } })).children(number),
                    },
                    { name: titles.Customer, cell: ({ customer }) => CustomerLink(h, visit, customer) },
                    { name: document.issuedOn, needsName: true, cell: ({ issuedOn }) => Day(h, words, issuedOn) },
                    { name: own.reason, cell: ({ reason }) => reason },
                    { name: document.amount, isNumber: true, cell: ({ total }) => format.money(total) },
                  ],
                }),
                Pager(h, words, search.before, nextOf(corrections), (more) =>
                  StaffRoute.Corrections.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListCorrections.layer));
