/** What the operator has to tell, the newest first. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { foreign } from "#components/Prose";
import { Moment, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { CalendarDate } from "#domain/CalendarDate";
import { addressIn } from "#domain/Site";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Feed } from "./Feed.ts";

class ReadNews extends UiHttpApi.QueryService<ReadNews>()("customer/ReadNews", {
  ...queries,
  group: "content",
  endpoint: "announcements",
}) {}
class ListNewsMonths extends UiHttpApi.QueryService<ListNewsMonths>()("customer/ListNewsMonths", {
  ...queries,
  group: "content",
  endpoint: "announcementMonths",
}) {}

const monthName = ({ format }: Wording, month: string) => format.month(CalendarDate.make(`${month}-01`));

export const News = Html.component({
  name: "News",
  props: Schema.Struct({ route: CustomerRoute.subset(["News"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    news: {
      query: ReadNews,
      args: ({ props: { route }, reads: { words } }) => ({ query: { ...route.search, language: words.language } }),
    },
    months: { query: ListNewsMonths, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { news: own } = texts.content;
      const { before, month } = h.props.route.search;
      const months = Option.getOrElse(AsyncResult.value(h.queries.months), Array.empty);
      const href = addressIn(visit.site, addresses.content.newsFeed({ query: { language: words.language } }));
      return Page(h, {
        props: { title: texts.titles.News },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            month !== undefined &&
              h.div
                .class("row")
                .children(h.h2(monthName(words, month)), h.a.attr("href", CustomerRoute.News.href()).children(own.all)),
            Loaded(h, words, h.queries.news, (news) =>
              Array.isReadonlyArrayEmpty(news.entries)
                ? h.p.class("empty").children(own.empty)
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
                    Pager(h, words, before, nextOf(news), (search) =>
                      CustomerRoute.News.href({ search: { ...(month === undefined ? {} : { month }), ...search } }),
                    ),
                  ),
            ),
            months.length > 1 &&
              h.section
                .class("stack")
                .children(
                  h.h2(own.archive),
                  h.ul
                    .class("row choices")
                    .children(
                      ...Array.map(months, (each) =>
                        h.li
                          .key(each.month)
                          .children(
                            h.a
                              .attr("href", CustomerRoute.News.href({ search: { month: each.month } }))
                              .children(monthName(words, each.month)),
                            h.span.class("faint small").children(` ${words.format.number(each.announcements)}`),
                          ),
                      ),
                    ),
                ),
            h.p(Feed(h, { props: { href, label: own.feed } })),
          ),
      });
    },
  })
  .pipe(Component.provide([ReadNews.layer, ListNewsMonths.layer]));
