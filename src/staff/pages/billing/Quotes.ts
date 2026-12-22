/** The quotes that staff have written. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Day, Pager } from "#components/Show";
import { QuoteBadge } from "#components/Status";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { QuoteStage } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { List } from "../../List.ts";
import { StaffRoute } from "../../routes.ts";
import { Selection } from "../../Selection.ts";
import { Several } from "../../Several.ts";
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
      const { common, document, vocabulary } = words.messages;
      const { billing, sales, titles } = texts;
      const own = billing.quotes;
      const { search } = h.props.route;
      const { before, ...filter } = search;
      const { customerId } = filter;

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
              FilterText({ label: own.search, name: "search", value: search.search }),
              FilterChoice({
                label: sales.state,
                name: "stage",
                value: search.stage,
                options: Array.map(QuoteStage.literals, (value) => ({ value, label: vocabulary.quoteStage[value] })),
              }),
            ),
            Selection(h, texts, [customerId], StaffRoute.Quotes.href()),
            Loaded(h, words, h.queries.quotes, (quotes) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  texts,
                  { rows: quotes.entries, name: ({ subject }) => subject, actions: false },
                  List(h, words, texts, {
                    label: titles.Quotes,
                    rows: quotes.entries,
                    name: ({ subject }) => subject,
                    href: ({ id }) => StaffRoute.Quote.href({ params: { id } }),
                    empty: Array.isReadonlyArrayEmpty(Struct.keys(filter)) ? common.nothing : common.notFound,
                    first: { name: titles.Quote },
                    about: (row, { number }) => [row.div.class("faint small").children(number)],
                    columns: [
                      {
                        name: sales.state,
                        isBeside: true,
                        cell: (row, { isExpired, stage }) =>
                          isExpired && stage === "delivered"
                            ? Badge(row, "quiet", own.expired)
                            : QuoteBadge(row, words, stage),
                      },
                      {
                        name: own.recipient,
                        cell: (row, { recipient }) => QuoteRecipient(row, words, visit, recipient),
                      },
                      {
                        name: document.validUntil,
                        needsName: true,
                        cell: (row, { validUntil }) => Day(row, words, validUntil),
                      },
                      {
                        name: own.sum,
                        needsName: true,
                        isNumber: true,
                        cell: (_, { sum }) => words.format.money(sum),
                      },
                    ],
                  }),
                ),
                Pager(h, words, before, nextOf(quotes), (more) =>
                  StaffRoute.Quotes.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ListQuotes.layer));
