/** One piece of news. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { beginningOf, foreign, Prose } from "#components/Prose";
import { Moment } from "#components/Show";
import { Words } from "#components/Words";
import { nameOfNetwork } from "#domain/Networks";
import { shareAddress } from "#domain/Sharing";

import * as About from "../../About.ts";
import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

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
  reads: { words: Words, texts: Texts, visit: Visit },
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
      const { texts, visit, words } = h.reads;
      const { news: own } = texts.content;
      const { shareOn, url } = visit.site;
      const here = new URL(CustomerRoute.Announcement.href({ params: h.props.route.params }), url).href;
      return LoadedPage(h, words, h.queries.announcement, ({ body, publishedAt, title }) =>
        Page(h, {
          props: {
            title: title.text,
            description: beginningOf(body.text),
            about: About.reading("NewsArticle", visit.site, { title, body, at: publishedAt }),
          },
          view: (page) =>
            h.article.class("stack").children(
              h.header.children(
                page.title(h.h1.attr("lang", foreign(words, title))),
                h.div.class("faint small").children(Moment(h, words, publishedAt)),
              ),
              h.div.attr("lang", foreign(words, body)).children(Prose(h, body.text)),
              Array.isReadonlyArrayNonEmpty(shareOn) &&
                h.div.class("row").children(
                  h.span(own.share),
                  ...Array.map(shareOn, (network) =>
                    h.a
                      .key(network)
                      .attrs({
                        href: shareAddress(network, { title: title.text, url: here }),
                        rel: "external nofollow noopener",
                        target: "_blank",
                      })
                      .children(nameOfNetwork(network)),
                  ),
                ),
              h.p.children(h.a.attr("href", CustomerRoute.News.href()).children(own.all)),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide(GetAnnouncement.layer));
