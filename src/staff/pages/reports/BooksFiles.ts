/** The files of the books for any days, for whoever needs others than whole months. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Loaded } from "#components/Loaded";
import { SpanViews } from "#components/SpanViews";
import { Words } from "#components/Words";
import { addressIn } from "#domain/Site";
import { SpanFilter, spanOf } from "#domain/Spans";

import { addresses, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

export class GetBooks extends UiHttpApi.QueryService<GetBooks>()("staff/GetBooks", {
  ...queries,
  group: "reports",
  endpoint: "books",
}) {}

export const BooksFiles = Html.component({
  name: "BooksFiles",
  props: SpanFilter,
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { books: { query: GetBooks, args: ({ props }) => ({ query: props }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { books: own } = texts.reports;
      const { from, until } = h.props;
      const span = spanOf(h.props, words.today);
      const file = (label: string, href: string) =>
        LinkButton(h, { label, icon: "download", href: addressIn(visit.site, href) }).attrs({
          rel: "external",
          download: "",
        });
      return h.div.class("stack stack-l").children(
        h.div
          .class("stack stack-s")
          .children(
            SpanViews(h, { props: { span, from, until, today: words.today } }),
            h.p.class("faint").children(words.format.span(span)),
          ),
        Loaded(h, words, h.queries.books, ({ datev }) =>
          h.div
            .class("stack")
            .children(
              h.div
                .class("row")
                .children(
                  file(own.journal, addresses.reports.journal({ query: h.props })),
                  datev === "ready" && file(own.datev, addresses.reports.datev({ query: h.props })),
                ),
              h.p
                .class("faint small")
                .children({ ready: own.left, not_set_up: own.datevNotSetUp, two_years: own.datevTwoYears }[datev]),
            ),
        ),
      );
    },
  })
  .pipe(Component.provide(GetBooks.layer));
