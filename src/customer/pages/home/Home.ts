/** Where everyone begins: customers with what they have, and visitors with what there is. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Brief } from "#components/Brief";
import { LinkButton } from "#components/Button";
import { Page } from "#components/Page";
import { beginningOf, foreign, Prose } from "#components/Prose";
import { Head } from "#components/Record";
import { Moment } from "#components/Show";
import { Words } from "#components/Words";
import type { StartView } from "#domain/Front";
import { leastOf } from "#domain/Store";

import * as About from "../../About.ts";
import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListExtensions, lookOf, ShowFront } from "../store/Queries.ts";
import { SearchForm } from "../store/SearchForm.ts";
import { priceOf } from "../store/Shelf.ts";
import { Overview } from "./Overview.ts";

class ShowStart extends UiHttpApi.QueryService<ShowStart>()("customer/home/ShowStart", {
  ...queries,
  group: "content",
  endpoint: "start",
}) {}
class ListNews extends UiHttpApi.QueryService<ListNews>()("customer/home/ListNews", {
  ...queries,
  group: "content",
  endpoint: "announcements",
}) {}

export const Home = Html.component({
  name: "Home",
  props: Schema.Struct({ route: CustomerRoute.subset(["Home"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    news: {
      query: ListNews,
      args: ({ reads: { visit } }) =>
        visit.session === null ? { query: { language: visit.reading.language, place: "home" as const } } : undefined,
    },
    start: {
      query: ShowStart,
      args: ({ reads: { visit } }) =>
        visit.session === null ? { query: { language: visit.reading.language } } : undefined,
    },
    front: {
      query: ShowFront,
      args: ({ reads: { visit } }) => (visit.session === null ? { query: lookOf(visit.reading) } : undefined),
    },
    extensions: {
      query: ListExtensions,
      args: ({ reads: { visit } }) => (visit.session === null ? { query: lookOf(visit.reading) } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { home: own, store, titles } = texts;
      const { format } = words;
      const { session, site } = visit;
      if (session !== null) return Overview(h, { props: {} });
      const written = Option.getOrNull(AsyncResult.value(h.queries.start));
      const { extensions, front, news } = h.queries;
      const latest = () =>
        Brief(h, words, news, {
          title: titles.News,
          all: { label: texts.content.news.all, href: CustomerRoute.News.href() },
          empty: { text: texts.content.news.empty, add: null },
          what: ({ id, title }) =>
            h.a
              .attrs({
                href: CustomerRoute.Announcement.href({ params: { id } }),
                lang: foreign(words, title),
              })
              .children(title.text),
          state: ({ publishedAt }) => h.span.class("faint").children(Moment(h, words, publishedAt)),
        });

      const help = () =>
        h.section
          .class("stack")
          .children(
            h.h2(titles.Help),
            h.div
              .class("row")
              .children(
                LinkButton(h, { label: titles.Help, href: CustomerRoute.Help.href() }),
                LinkButton(h, { label: titles.NewTicket, href: CustomerRoute.NewTicket.href() }),
              ),
          );

      /** What visitors find, in the order that the operator wants. */
      const forVisitors = ({ panels, parts }: StartView) => {
        const groups = Option.match(AsyncResult.value(front), {
          onNone: () => [],
          onSome: ({ currency, groups: found }) =>
            Array.map(found, (group) => ({
              ...group,
              price: Option.map(leastOf(group), (least) => priceOf(words, store, currency, least)),
            })),
        });
        const hasDomains = Option.exists(AsyncResult.value(extensions), (found) =>
          Array.isReadonlyArrayNonEmpty(found.extensions),
        );
        const sections = {
          panels: () =>
            Array.isReadonlyArrayNonEmpty(panels) &&
            h.div.class("wide columns").children(
              ...Array.map(panels, ({ text, title, url }, index) =>
                h.article
                  .key(`${index}`)
                  .class("card stack")
                  .attr("lang", foreign(words, title))
                  .children(
                    h.h2
                      .class("card-title")
                      .children(url === null ? title.text : h.a.attr("href", url).children(title.text)),
                    text !== null && h.div.attr("lang", text.language).children(Prose(h, text.text)),
                  ),
              ),
            ),
          domains: () =>
            hasDomains &&
            h.section.class("wide stack").children(h.h2(titles.DomainSearch), SearchForm(h, words, texts, {})),
          products: () =>
            Array.isReadonlyArrayNonEmpty(groups) &&
            h.section.class("wide stack").children(
              h.div
                .class("row-apart")
                .children(h.h2(own.offers), h.a.attr("href", CustomerRoute.Store.href()).children(own.allOffers)),
              h.div.class("columns").children(
                ...Array.map(groups, ({ headline, id, name, price, products, slug }) =>
                  h.article
                    .key(id)
                    .class("card stack")
                    .children(
                      h.h3(
                        h.a
                          .attrs({
                            href: CustomerRoute.ProductGroup.href({ params: { group: slug } }),
                            lang: foreign(words, name),
                          })
                          .children(name.text),
                      ),
                      headline.text !== "" && h.p.attr("lang", foreign(words, headline)).children(headline.text),
                      Option.isSome(price) && h.p(h.strong(store.from(price.value))),
                      h.p.class("faint").children(format.list(Array.map(products, (product) => product.name.text))),
                    ),
                ),
              ),
            ),
          news: latest,
          help,
        };
        return h.div
          .class("parts")
          .children(...Array.map(parts, (part) => h.div.key(part).class("part").children(sections[part]())));
      };

      const headline = written?.headline ?? null;
      const text = written?.text ?? null;
      return Page(h, {
        props: {
          title: headline?.text ?? site.companyName,
          description: text === null ? own.about(site.companyName) : beginningOf(text.text),
          about: About.company(site, visit.frame),
        },
        view: (page) =>
          h.section
            .class("stack stack-l")
            .children(
              Head(h, { title: page.title(h.h1) }),
              text !== null && h.div.attr("lang", foreign(words, text)).children(Prose(h, text.text)),
              written !== null && forVisitors(written),
            ),
      });
    },
  })
  .pipe(Component.provide([ShowStart.layer, ListNews.layer, ShowFront.layer, ListExtensions.layer]));
