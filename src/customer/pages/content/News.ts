/** What the operator has to tell, the newest first. */
import { Array, Schema, String } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { foreign } from "#components/Prose";
import { Moment, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ReadNews extends UiHttpApi.QueryService<ReadNews>()("customer/ReadNews", {
  ...queries,
  group: "content",
  endpoint: "announcements",
}) {}

export const News = Html.component({
  name: "News",
  props: Schema.Struct({ route: CustomerRoute.subset(["News"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    news: {
      query: ReadNews,
      args: ({ props: { route }, reads: { words } }) => ({ query: { ...route.search, language: words.language } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { before } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.News },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.news, (news) =>
              Array.isReadonlyArrayEmpty(news.entries)
                ? h.p.class("empty").children(texts.content.news.empty)
                : h.div.class("stack-l stack").children(
                    ...Array.map(news.entries, ({ body, id, publishedAt, title }) =>
                      h.article
                        .key(id)
                        .class("stack narrow")
                        .children(
                          h.div(
                            h.h2
                              .attr("lang", foreign(words, title))
                              .children(
                                h.a
                                  .attr("href", CustomerRoute.Announcement.href({ params: { id } }))
                                  .children(title.text),
                              ),
                            h.div.class("faint small").children(Moment(h, words, publishedAt)),
                          ),
                          h.p.class("glimpse").attr("lang", foreign(words, body)).children(String.trim(body.text)),
                        ),
                    ),
                    Pager(h, words, before, nextOf(news), (search) => CustomerRoute.News.href({ search })),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(ReadNews.layer));
