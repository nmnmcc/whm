/** Where everyone begins: visitors with what there is, and customers with what needs them now. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Brief } from "#components/Brief";
import { Page } from "#components/Page";
import { beginningOf, foreign, Prose } from "#components/Prose";
import { Moment } from "#components/Show";
import { OwnTicketBadge, ServiceBadge } from "#components/Status";
import { Words } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import type { StartView } from "#domain/Front";
import { leastOf } from "#domain/Store";
import type { ContactPermission } from "#domain/Vocabulary";

import * as About from "../../About.ts";
import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListExtensions, lookOf, ShowFront } from "../store/Queries.ts";
import { SearchForm } from "../store/SearchForm.ts";
import { priceOf } from "../store/Shelf.ts";
import { Waiting } from "./Waiting.ts";

class ListRunning extends UiHttpApi.QueryService<ListRunning>()("customer/home/ListRunning", {
  ...queries,
  group: "services",
  endpoint: "list",
}) {}
class ListRequests extends UiHttpApi.QueryService<ListRequests>()("customer/home/ListRequests", {
  ...queries,
  group: "tickets",
  endpoint: "list",
}) {}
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

/** Asks only if the reader may know it, or whoever may less would get a page full of refusals. */
const permitted = <A>(session: CustomerSession | null, needed: ContactPermission, args: A): A | undefined =>
  session !== null && mayAccess(session, needed) ? args : undefined;

export const Home = Html.component({
  name: "Home",
  props: Schema.Struct({ route: CustomerRoute.subset(["Home"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    services: {
      query: ListRunning,
      args: ({ reads: { visit } }) => permitted(visit.session, "services", { query: {} }),
    },
    tickets: {
      query: ListRequests,
      args: ({ reads: { visit } }) => permitted(visit.session, "support", { query: {} }),
    },
    news: { query: ListNews, args: ({ reads }) => ({ query: { language: reads.visit.reading.language } }) },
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
      const written = Option.getOrNull(AsyncResult.value(h.queries.start));
      const { extensions, front, news, services, tickets } = h.queries;
      const may = (needed: ContactPermission): boolean => session !== null && mayAccess(session, needed);
      // Visitors may write as well, but not everyone whom a customer lets in.
      const mayWrite = session === null || may("support");

      const forCustomers = () =>
        h.div.class("columns columns-l").children(
          may("services") &&
            Brief(h, words, services, {
              title: titles.Services,
              all: { label: own.allServices, href: CustomerRoute.Services.href() },
              empty: {
                text: texts.services.list.empty,
                add: may("orders") ? { label: texts.services.list.order, href: CustomerRoute.Store.href() } : null,
              },
              what: ({ domain, id, product }) =>
                h.div(
                  h.a.attr("href", CustomerRoute.Service.href({ params: { id } })).children(words.translate(product)),
                  domain !== null && h.div.class("small faint").children(format.host(domain)),
                ),
              state: ({ status }) => ServiceBadge(h, words, status),
            }),
          may("support") &&
            Brief(h, words, tickets, {
              title: titles.Tickets,
              all: { label: own.allTickets, href: CustomerRoute.Tickets.href() },
              empty: {
                text: texts.support.tickets.empty,
                add: { label: titles.NewTicket, href: CustomerRoute.NewTicket.href() },
              },
              what: ({ lastReplyAt, number, subject }) =>
                h.div(
                  h.a.attr("href", CustomerRoute.Ticket.href({ params: { number } })).children(subject),
                  h.div.class("small faint").children(Moment(h, words, lastReplyAt)),
                ),
              state: ({ status }) => OwnTicketBadge(h, words, status),
            }),
        );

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
            h.h2(own.questions),
            h.p(mayWrite ? own.helping : own.helpOnly),
            h.div
              .class("row")
              .children(
                LinkButton(h, { label: titles.Help, color: "outlined", href: CustomerRoute.Help.href() }),
                mayWrite &&
                  LinkButton(h, { label: titles.NewTicket, color: "outlined", href: CustomerRoute.NewTicket.href() }),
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
          title: session === null ? (headline?.text ?? own.welcome(site.companyName)) : titles.Home,
          ...(session === null
            ? {
                description: text === null ? own.about(site.companyName) : beginningOf(text.text),
                about: About.company(site, visit.frame),
              }
            : { isPrivate: true }),
        },
        view: (page) =>
          h.section
            .class("stack stack-l")
            .children(
              h.div
                .class("stack")
                .children(
                  page.title(h.h1),
                  session === null
                    ? text === null
                      ? h.p(own.about(site.companyName))
                      : h.div.attr("lang", foreign(words, text)).children(Prose(h, text.text))
                    : h.p(own.hello(visit.person?.name ?? session.name)),
                ),
              ...(session === null
                ? [written !== null && forVisitors(written)]
                : [
                    Waiting(h, { props: {} }),
                    forCustomers(),
                    h.div.class("columns columns-l").children(latest(), help()),
                  ]),
            ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListRunning.layer,
      ListRequests.layer,
      ShowStart.layer,
      ListNews.layer,
      ShowFront.layer,
      ListExtensions.layer,
    ]),
  );
