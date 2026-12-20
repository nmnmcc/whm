/** Articles that may answer a question while somebody is still writing it. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Words } from "#components/Words";

import { Texts } from "../../Texts.ts";
import { FindArticles } from "../content/Help.ts";
import { ArticleLink } from "../content/Sections.ts";

const most = 5;

export const Suggestions = Html.component({
  name: "Suggestions",
  props: Schema.Struct({ subject: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: FindArticles,
      args: ({ props: { subject }, reads: { words } }) => {
        const search = String.trim(String.slice(0, 100)(subject));
        return search === "" ? undefined : { query: { search, language: words.language } };
      },
      debounce: "500 millis",
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const found = Option.getOrElse(AsyncResult.value(h.queries.found), Array.empty);
      return h.div
        .attr("role", "status")
        .children(
          h.props.subject !== "" &&
            Array.isReadonlyArrayNonEmpty(found) &&
            h.div
              .class("notice stack")
              .children(
                h.p(texts.support.question.fitting),
                h.ul
                  .class("tree")
                  .children(
                    ...Array.map(Array.take(found, most), (article) =>
                      h.li.key(article.id).children(ArticleLink(h, words, article)),
                    ),
                  ),
              ),
        );
    },
  })
  .pipe(Component.provide([FindArticles.layer]));
