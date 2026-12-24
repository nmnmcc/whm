/** What the operator has to tell, the newest first. */
import { Array, Number, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Lines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { beginningOf, foreign } from "#components/Prose";
import { Beside, Head, Part } from "#components/Record";
import { Day, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { CalendarDate } from "#domain/CalendarDate";
import { addressIn } from "#domain/Site";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Feed } from "./Feed.ts";
import { NewsByMail } from "./NewsByMail.ts";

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
      const { format } = words;
      const { news: own } = texts.content;
      const { session, site } = visit;
      const { before, month } = h.props.route.search;
      const months = Option.getOrElse(AsyncResult.value(h.queries.months), Array.empty);
      const href = addressIn(site, addresses.content.newsFeed({ query: { language: words.language } }));
      const choice = (key: string, name: string, count: number, search: { readonly month?: string }) => ({
        key,
        name,
        href: CustomerRoute.News.href({ search }),
        isCurrent: search.month === month,
        end: h.span.class("faint small").children(format.number(count)),
      });
      return Page(h, {
        props: { title: texts.titles.News },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              about: month === undefined ? null : monthName(words, month),
              actions: [Feed(h, { props: { href, label: own.feed } })],
            }),
            Beside(
              h,
              [
                months.length > 1 &&
                  Part(
                    h,
                    { title: own.archive },
                    Lines(h, own.archive, [
                      choice("all", own.all, Number.sumAll(Array.map(months, (each) => each.announcements)), {}),
                      ...Array.map(months, (each) =>
                        choice(each.month, monthName(words, each.month), each.announcements, { month: each.month }),
                      ),
                    ]),
                  ),
                session !== null && mayAccess(session, "profile") && NewsByMail(h, {}),
              ],
              Loaded(h, words, h.queries.news, (news) =>
                Array.isReadonlyArrayEmpty(news.entries)
                  ? h.p.class("empty").children(own.empty)
                  : h.section.class("stack").children(
                      h.ol
                        .class("announcements")
                        .children(
                          ...Array.map(news.entries, ({ body, id, publishedAt, title }) =>
                            h.li
                              .key(id)
                              .children(
                                h.div.class("announcements-day").children(Day(h, words, format.dayOf(publishedAt))),
                                h.div.children(
                                  h.h2
                                    .attr("lang", foreign(words, title))
                                    .children(
                                      h.a
                                        .attr("href", CustomerRoute.Announcement.href({ params: { id } }))
                                        .children(title.text),
                                    ),
                                  h.p.attr("lang", foreign(words, body)).children(beginningOf(body.text)),
                                ),
                              ),
                          ),
                        ),
                      Pager(h, words, before, nextOf(news), (search) =>
                        CustomerRoute.News.href({ search: { ...(month === undefined ? {} : { month }), ...search } }),
                      ),
                    ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ReadNews.layer, ListNewsMonths.layer]));
