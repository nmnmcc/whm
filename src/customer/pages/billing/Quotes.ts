/** The quotes that were sent to the customer. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Day, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { QuoteState } from "./QuoteState.ts";

class ListQuotes extends UiHttpApi.QueryService<ListQuotes>()("customer/ListQuotes", {
  ...queries,
  group: "quotes",
  endpoint: "list",
}) {}

export const Quotes = Html.component({
  name: "Quotes",
  props: Schema.Struct({ route: CustomerRoute.subset(["Quotes"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { quotes: { query: ListQuotes, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { document } = words.messages;
      const { quotes: own } = texts.billing;
      const { before, ...search } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.Quotes },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.quotes, (quotes) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: quotes.entries,
                  key: ({ id }) => id,
                  empty: { text: own.empty, add: null },
                  columns: [
                    {
                      name: own.subject,
                      cell: ({ id, number, subject }) =>
                        h.div(
                          h.a.attr("href", CustomerRoute.Quote.href({ params: { id } })).children(subject),
                          h.div.class("small faint").children(number),
                        ),
                    },
                    {
                      name: texts.billing.invoices.status,
                      cell: (quote) => QuoteState(h, words, own, quote),
                    },
                    { name: document.validUntil, needsName: true, cell: ({ validUntil }) => Day(h, words, validUntil) },
                  ],
                }),
                Pager(h, words, before, nextOf(quotes), (more) =>
                  CustomerRoute.Quotes.href({ search: { ...search, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListQuotes.layer));
