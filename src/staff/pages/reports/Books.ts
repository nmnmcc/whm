/** The postings of some days as files for an accountant: a journal for any program, and a batch for DATEV. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { SpanChips } from "#components/SpanChips";
import { Words } from "#components/Words";
import { addressIn } from "#domain/Site";
import { spanOf } from "#domain/Spans";

import { addresses, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetBooks extends UiHttpApi.QueryService<GetBooks>()("staff/GetBooks", {
  ...queries,
  group: "reports",
  endpoint: "books",
}) {}

export const Books = Html.component({
  name: "Books",
  props: Schema.Struct({ route: StaffRoute.subset(["Books"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { books: { query: GetBooks, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const own = texts.reports.books;
      const { search } = h.props.route;
      const span = spanOf(search, words.today);
      const file = (label: string, href: string) =>
        LinkButton(h, { label, icon: "download", color: "outlined", href: addressIn(visit.site, href) }).attrs({
          rel: "external",
          download: "",
        });
      const setUp = visit.sees("Settings")
        ? LinkButton(h, {
            label: own.setUp,
            icon: "settings",
            color: "text",
            href: StaffRoute.Settings.href({ params: { section: "books" } }),
          })
        : null;
      return Page(h, {
        props: { title: texts.titles.Books },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: own.about }),
            h.div
              .class("stack stack-s")
              .children(
                h.p.class("faint").children(words.format.span(span)),
                SpanChips(h, { props: { span, from: search.from, until: search.until, today: words.today } }),
              ),
            Loaded(h, words, h.queries.books, ({ datev, isSetUp }) =>
              isSetUp
                ? h.div
                    .class("stack")
                    .children(
                      h.div
                        .class("row")
                        .children(
                          file(own.journal, addresses.reports.journal({ query: search })),
                          datev === "ready" && file(own.datev, addresses.reports.datev({ query: search })),
                        ),
                      datev === "not_set_up" && h.p.class("row").children(own.datevNotSetUp, setUp),
                      datev === "two_years" && h.p.children(own.datevTwoYears),
                      h.p.class("faint").children(own.left),
                    )
                : h.div.class("notice").children(h.p(own.notSetUp), setUp),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(GetBooks.layer));
