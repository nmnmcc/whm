/** Where everyone begins: customers with what they have, and visitors with what there is. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { beginningOf, foreign, Prose } from "#components/Prose";
import { Head, Part } from "#components/Record";
import { Day } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { newsAtStart, type StartView } from "#domain/Front";

import * as About from "../../About.ts";
import { queries } from "../../Client.ts";
import { isOpenTo } from "../../Navigation.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ExtensionPrices } from "../store/ExtensionPrices.ts";
import { listedIn, PriceList, TaxNote } from "../store/PriceList.ts";
import { ListExtensions, listLookOf, ShowFront } from "../store/Queries.ts";
import { SearchForm } from "../store/SearchForm.ts";
import { NetworkBrief } from "./NetworkBrief.ts";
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
      args: ({ reads: { visit } }) => (visit.session === null ? { query: listLookOf(visit.reading) } : undefined),
    },
    extensions: {
      query: ListExtensions,
      args: ({ reads: { visit } }) => (visit.session === null ? { query: listLookOf(visit.reading) } : undefined),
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

      /** What the operator says, where that is a part of the page and there is anything. */
      const beginning = written !== null && Array.contains(written.parts, "headline") ? written : null;
      const headline = beginning?.headline ?? null;
      const said = beginning?.text ?? null;

      /** What visitors find, in the order that the operator wants. */
      const forVisitors = <Title extends View.Children<never>[number]>({ panels, parts }: StartView, head: Title) => {
        const sold = Option.filter(AsyncResult.value(extensions), (found) =>
          Array.isReadonlyArrayNonEmpty(found.extensions),
        );
        const listed = Option.flatMap(AsyncResult.value(front), ({ currency, groups, taxes }) =>
          Option.map(Option.liftPredicate(listedIn(groups), Array.isReadonlyArrayNonEmpty), (rows) => ({
            currency,
            rows,
            taxes,
          })),
        );
        const sections = {
          headline: () =>
            (headline !== null || said !== null) &&
            h.div
              .class("wide stack stack-l")
              .children(head, said !== null && h.div.attr("lang", foreign(words, said)).children(Prose(h, said.text))),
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
            Option.isSome(sold) &&
            h.div
              .class("wide stack")
              .children(
                h.h2.class("display").children(titles.Domains),
                SearchForm(h, words, texts, {}),
                ExtensionPrices(h, words, sold.value),
              ),
          products: () =>
            Option.isSome(listed) &&
            h.div
              .class("wide stack")
              .children(
                h.h2.class("display").children(titles.ProductGroup),
                PriceList(h, words, texts, listed.value),
                TaxNote(h, words, store, listed.value.taxes),
              ),
          status: () => isOpenTo("Status", null, site) && NetworkBrief(h, {}),
          news: () =>
            Loaded(h, words, news, ({ entries }) =>
              Part(
                h,
                {
                  title: titles.News,
                  more: h.a.attr("href", CustomerRoute.News.href()).children(texts.content.news.all),
                },
                Table(h, words, {
                  rows: Array.take(entries, newsAtStart),
                  key: ({ id }) => id,
                  empty: { text: texts.content.news.empty, add: null },
                  columns: [
                    {
                      name: texts.content.news.title,
                      cell: ({ id, title }) =>
                        h.a
                          .attrs({
                            href: CustomerRoute.Announcement.href({ params: { id } }),
                            lang: foreign(words, title),
                          })
                          .children(title.text),
                    },
                    {
                      name: texts.content.status.day,
                      isNumber: true,
                      cell: ({ publishedAt }) => Day(h, words, format.dayOf(publishedAt)),
                    },
                  ],
                }),
              ),
            ),
          help: () =>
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
              ),
        };
        return h.div
          .class("parts")
          .children(
            ...Array.map(parts, (part) =>
              h.div.key(part).class("part").attr("data-part", part).children(sections[part]()),
            ),
          );
      };

      return Page(h, {
        props: {
          title: headline?.text ?? site.companyName,
          description: said === null ? own.about(site.companyName) : beginningOf(said.text),
          about: About.company(site, visit.frame),
        },
        view: (page) =>
          h.section.class("stack stack-l").children(
            // Whoever has nothing to say here begins with what there is.
            headline === null && page.title(h.h1.class("unseen")),
            written !== null &&
              forVisitors(
                written,
                headline !== null &&
                  Head(h, { title: page.title(h.h1.class("display").attr("lang", foreign(words, headline))) }),
              ),
          ),
      });
    },
  })
  .pipe(Component.provide([ShowStart.layer, ListNews.layer, ShowFront.layer, ListExtensions.layer]));
