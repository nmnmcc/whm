/** The quotes that staff have written. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterKept, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Day, Pager } from "#components/Show";
import { QuoteBadge } from "#components/Status";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { QuoteStage } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { QuoteRecipient } from "./QuoteRecipient.ts";

class ListQuotes extends UiHttpApi.QueryService<ListQuotes>()("staff/ListQuotes", {
  ...queries,
  group: "staffQuotes",
  endpoint: "list",
}) {}

export const Quotes = Html.component({
  name: "Quotes",
  props: Schema.Struct({ route: StaffRoute.subset(["Quotes"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { quotes: { query: ListQuotes, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { document, vocabulary } = words.messages;
      const { billing, sales, titles } = texts;
      const own = billing.quotes;
      const { search } = h.props.route;
      const { customerId } = search;

      return Page(h, {
        props: { title: titles.Quotes },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: titles.NewQuote,
              href: StaffRoute.NewQuote.href({ search: customerId === undefined ? {} : { customer: customerId } }),
            }),
            Filter(
              h,
              words,
              StaffRoute.Quotes.href(),
              FilterText(h, { label: own.search, name: "search", value: search.search }),
              FilterChoice(h, words, {
                label: sales.state,
                name: "stage",
                value: search.stage,
                options: Array.map(QuoteStage.literals, (value) => ({ value, label: vocabulary.quoteStage[value] })),
              }),
              FilterKept(h, "customerId", customerId),
            ),
            Selection(h, texts, [customerId], StaffRoute.Quotes.href()),
            Loaded(h, words, h.queries.quotes, (quotes) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: quotes.entries,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: titles.Quote,
                      cell: ({ id, number, subject }) =>
                        h.div(
                          h.a.attr("href", StaffRoute.Quote.href({ params: { id } })).children(subject),
                          h.div.class("faint small").children(number),
                        ),
                    },
                    {
                      name: sales.state,
                      cell: ({ isExpired, stage }) =>
                        isExpired && stage === "delivered"
                          ? Badge(h, "quiet", own.expired)
                          : QuoteBadge(h, words, stage),
                    },
                    { name: own.recipient, cell: ({ recipient }) => QuoteRecipient(h, visit, recipient) },
                    { name: document.validUntil, needsName: true, cell: ({ validUntil }) => Day(h, words, validUntil) },
                    { name: own.sum, isNumber: true, cell: ({ sum }) => words.format.money(sum) },
                  ],
                }),
                Pager(h, words, search.before, nextOf(quotes), (more) =>
                  StaffRoute.Quotes.href({ search: { ...Struct.omit(search, ["before"]), ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListQuotes.layer));
