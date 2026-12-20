/** The articles of the help, for those who write them. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Heading } from "#components/Editing";
import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { choicesOf, ListCategories, placesOf, shareOf } from "./Sections.ts";

class ListArticles extends UiHttpApi.QueryService<ListArticles>()("staff/ListArticles", {
  ...queries,
  group: "staffContent",
  endpoint: "articles",
}) {}

export const Articles = Html.component({
  name: "Articles",
  props: Schema.Struct({ route: StaffRoute.subset(["Articles"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    articles: { query: ListArticles, args: ({ props }) => ({ query: props.route.search }) },
    categories: { query: ListCategories, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { announcements, articles: own } = texts.content;
      const { before, ...search } = h.props.route.search;
      const places = placesOf(words, Option.getOrElse(AsyncResult.value(h.queries.categories), Array.empty));
      const choices = choicesOf(places);

      return Page(h, {
        props: { title: texts.titles.Articles },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), { label: texts.titles.NewArticle, href: StaffRoute.NewArticle.href() }),
            Filter(
              h,
              words,
              StaffRoute.Articles.href(),
              FilterChoice(h, words, {
                label: own.category,
                name: "categoryId",
                value: search.categoryId,
                options: choices,
              }),
            ),
            Loaded(h, words, h.queries.articles, (articles) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: articles.entries,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: announcements.title,
                      cell: ({ id, readers, title }) =>
                        h.div
                          .class("row")
                          .children(
                            h.a
                              .attr("href", StaffRoute.Article.href({ params: { id } }))
                              .children(words.translate(title)),
                            readers !== "everyone" && Badge(h, "quiet", words.messages.vocabulary.readers[readers]),
                          ),
                    },
                    {
                      name: own.category,
                      cell: ({ categoryId }) =>
                        Option.match(
                          Array.findFirst(choices, ({ value }) => value === categoryId),
                          { onNone: () => "", onSome: ({ label }) => label },
                        ),
                    },
                    { name: own.changed, needsName: true, cell: ({ updatedAt }) => Moment(h, words, updatedAt) },
                    {
                      name: own.views,
                      isNumber: true,
                      needsName: true,
                      cell: ({ views }) => words.format.number(views),
                    },
                    {
                      name: own.useful,
                      needsName: true,
                      cell: ({ useful, useless }) =>
                        useful + useless > 0 && own.ofVotes(...shareOf(words, useful, useful + useless)),
                    },
                  ],
                }),
                Pager(h, words, before, nextOf(articles), (more) =>
                  StaffRoute.Articles.href({ search: { ...search, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListArticles.layer, ListCategories.layer]));
