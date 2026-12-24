/** The quotes that were sent to the customer. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Several } from "#components/Several";
import { Day, Empty, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { OwnQuoteState } from "#domain/Quotes";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { QuoteState, quoteStateName } from "./QuoteState.ts";

class ListQuotes extends UiHttpApi.QueryService<ListQuotes>()("customer/ListQuotes", {
  ...queries,
  group: "quotes",
  endpoint: "list",
}) {}
class SumUpQuotes extends UiHttpApi.QueryService<SumUpQuotes>()("customer/SumUpQuotes", {
  ...queries,
  group: "quotes",
  endpoint: "summary",
}) {}

export const Quotes = Html.component({
  name: "Quotes",
  props: Schema.Struct({ route: CustomerRoute.subset(["Quotes"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    quotes: { query: ListQuotes, args: ({ props }) => ({ query: props.route.search }) },
    summary: { query: SumUpQuotes, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const {
        texts,
        visit: { session },
        words,
      } = h.reads;
      const { format, messages } = words;
      const { common, document } = messages;
      const { invoices, quotes: own } = texts.billing;
      const { before, ...selection } = h.props.route.search;
      const title = texts.titles.Quotes;
      return Page(h, {
        props: { title, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                session !== null &&
                  mayAccess(session, "support") &&
                  LinkButton(h, {
                    label: own.ask,
                    icon: "add",
                    href: CustomerRoute.NewTicket.href({ search: { subject: own.ask } }),
                  }),
              ],
            }),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: selection.search }),
              FilterChoice({
                label: invoices.status,
                name: "state",
                value: selection.state,
                options: Array.map(OwnQuoteState.literals, (value) => ({
                  value,
                  label: quoteStateName(words, texts, value),
                })),
              }),
              FilterChoice({
                label: common.payMethods.year,
                name: "year",
                value: selection.year,
                options: Option.match(AsyncResult.value(h.queries.summary), {
                  onNone: () => [],
                  onSome: ({ years }) => Array.map(years, (value) => ({ value, label: value })),
                }),
              }),
            ),
            Loaded(h, words, h.queries.quotes, (quotes) =>
              Array.isReadonlyArrayEmpty(quotes.entries)
                ? Empty(h, {
                    text: Array.isReadonlyArrayEmpty(Struct.keys(selection)) ? own.empty : common.notFound,
                    add: null,
                  })
                : h.div.class("stack").children(
                    Several(
                      h,
                      words,
                      { rows: quotes.entries, name: ({ number }) => number, actions: false },
                      List(h, words, {
                        label: title,
                        rows: quotes.entries,
                        name: ({ number }) => number,
                        href: ({ id }) => CustomerRoute.Quote.href({ params: { id } }),
                        first: { name: own.number },
                        columns: [
                          { name: own.subject, cell: (_, { subject }) => subject },
                          {
                            name: own.sentOn,
                            cell: (within, { sentOn }) => (sentOn === null ? null : Day(within, words, sentOn)),
                          },
                          {
                            name: document.validUntil,
                            cell: (within, { validUntil }) => Day(within, words, validUntil),
                          },
                          { name: invoices.status, cell: (within, quote) => QuoteState(within, words, texts, quote) },
                          {
                            name: texts.titles.Invoice,
                            cell: (within, { invoices: raised }) =>
                              within.div.class("row").children(
                                ...Array.map(raised, ({ id, number }) =>
                                  within.a
                                    .key(id)
                                    .attr("href", CustomerRoute.Invoice.href({ params: { id } }))
                                    .children(number ?? texts.titles.Invoice),
                                ),
                              ),
                          },
                          { name: document.total, isNumber: true, cell: (_, { total }) => format.money(total) },
                        ],
                        next: ({ id, isAsked, isExpired, stage }) =>
                          stage !== "delivered" || (isExpired && isAsked)
                            ? null
                            : isExpired
                              ? { label: own.askAgain, href: CustomerRoute.Quote.href({ params: { id } }) }
                              : {
                                  label: own.accept,
                                  href: CustomerRoute.Quote.href({ params: { id }, search: { form: "accept" } }),
                                },
                      }),
                    ),
                    Pager(h, words, before, nextOf(quotes), (more) =>
                      CustomerRoute.Quotes.href({ search: { ...selection, ...more } }),
                    ),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListQuotes.layer, SumUpQuotes.layer]));
