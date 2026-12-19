/** One piece of news. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { beginningOf, foreign, Prose } from "#components/Prose";
import { Moment } from "#components/Show";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetAnnouncement extends UiHttpApi.QueryService<GetAnnouncement>()("customer/GetAnnouncement", {
  ...queries,
  group: "content",
  endpoint: "announcement",
}) {}

export const Announcement = Html.component({
  name: "Announcement",
  props: Schema.Struct({ route: CustomerRoute.subset(["Announcement"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    announcement: {
      query: GetAnnouncement,
      args: ({ props: { route }, reads: { words } }) => ({ params: route.params, query: { language: words.language } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      return LoadedPage(h, words, h.queries.announcement, ({ body, publishedAt, title }) =>
        Page(h, {
          props: { title: title.text, description: beginningOf(body.text) },
          view: (page) =>
            h.article
              .class("stack")
              .children(
                h.header.children(
                  page.title(h.h1.attr("lang", foreign(words, title))),
                  h.div.class("faint small").children(Moment(h, words, publishedAt)),
                ),
                h.div.attr("lang", foreign(words, body)).children(Prose(h, body.text)),
                h.p.children(h.a.attr("href", CustomerRoute.News.href()).children(texts.content.news.all)),
              ),
        }),
      );
    },
  })
  .pipe(Component.provide(GetAnnouncement.layer));
