/** Where everyone begins: visitors with what there is, and customers with what needs them now. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, DateTime, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Brief } from "#components/Brief";
import { Page } from "#components/Page";
import { beginningOf, foreign, Prose } from "#components/Prose";
import { Day, Moment } from "#components/Show";
import { DomainBadge, IssueBadge, QuoteBadge, ServiceBadge, TicketBadge } from "#components/Status";
import { Words } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import * as CalendarDate from "#domain/CalendarDate";
import type { StartView } from "#domain/Front";
import type { NetworkIssueId } from "#domain/Ids";
import { type ContactPermission, mayRead } from "#domain/Vocabulary";

import * as About from "../../About.ts";
import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListServiceIssues } from "../services/ServiceIssues.ts";
import { ListExtensions, lookOf, ShowFront } from "../store/Queries.ts";
import { SearchForm } from "../store/SearchForm.ts";

class ListUnpaid extends UiHttpApi.QueryService<ListUnpaid>()("customer/home/ListUnpaid", {
  ...queries,
  group: "billing",
  endpoint: "invoices",
}) {}
class ListOffers extends UiHttpApi.QueryService<ListOffers>()("customer/home/ListOffers", {
  ...queries,
  group: "quotes",
  endpoint: "list",
}) {}
class ListRunning extends UiHttpApi.QueryService<ListRunning>()("customer/home/ListRunning", {
  ...queries,
  group: "services",
  endpoint: "list",
}) {}
class ListEnding extends UiHttpApi.QueryService<ListEnding>()("customer/home/ListEnding", {
  ...queries,
  group: "domains",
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
class ListIssues extends UiHttpApi.QueryService<ListIssues>()("customer/home/ListIssues", {
  ...queries,
  group: "content",
  endpoint: "networkIssues",
}) {}

/** How early someone is told that a domain ends, so that there is time to decide. */
const daysBefore = 60;

/** How early everyone is told of maintenance. */
const daysAhead = 7;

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
    unpaid: {
      query: ListUnpaid,
      args: ({ reads: { visit } }) => permitted(visit.session, "billing", { query: { status: "unpaid" as const } }),
    },
    quotes: {
      query: ListOffers,
      args: ({ reads: { visit } }) => permitted(visit.session, "billing", { query: { stage: "delivered" as const } }),
    },
    services: {
      query: ListRunning,
      args: ({ reads: { visit } }) => permitted(visit.session, "services", { query: {} }),
    },
    domains: {
      query: ListEnding,
      args: ({ reads: { visit, words } }) =>
        permitted(visit.session, "domains", { query: { endsBefore: CalendarDate.addDays(words.today, daysBefore) } }),
    },
    tickets: {
      query: ListRequests,
      args: ({ reads: { visit } }) => permitted(visit.session, "support", { query: {} }),
    },
    news: { query: ListNews, args: ({ reads }) => ({ query: { language: reads.visit.reading.language } }) },
    issues: {
      query: ListIssues,
      args: ({ reads: { visit } }) =>
        mayRead(visit.site.networkReaders, visit.session !== null)
          ? { query: { language: visit.reading.language } }
          : undefined,
    },
    ownIssues: {
      query: ListServiceIssues,
      args: ({ reads: { visit } }) =>
        permitted(visit.session, "services", { query: { language: visit.reading.language } }),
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
      const written = Option.getOrNull(AsyncResult.value(h.queries.start));
      const { domains, extensions, front, issues, news, ownIssues, quotes, services, tickets, unpaid } = h.queries;
      const may = (needed: ContactPermission): boolean => session !== null && mayAccess(session, needed);
      // Visitors may write as well, but not everyone whom a customer lets in.
      const mayWrite = session === null || may("support");

      /** What is wrong now or will be soon, for whoever wonders why something does not work. */
      const affecting = Option.getOrElse(AsyncResult.value(ownIssues), Array.empty);
      const isOwn = (id: NetworkIssueId) => Array.some(affecting, (issue) => issue.id === id);
      const published = Option.match(AsyncResult.value(issues), { onNone: () => [], onSome: ({ entries }) => entries });
      const trouble = Array.filter(
        [...affecting, ...Array.filter(published, ({ id }) => !isOwn(id))],
        ({ startsAt, status }) =>
          status !== "resolved" && DateTime.isLessThan(startsAt, DateTime.add(visit.openedAt, { days: daysAhead })),
      );
      const open = Option.match(AsyncResult.value(quotes), {
        onNone: () => [],
        onSome: ({ entries }) => Array.filter(entries, ({ isExpired }) => !isExpired),
      });
      const isEnding = Option.exists(AsyncResult.value(domains), ({ entries }) =>
        Array.isReadonlyArrayNonEmpty(entries),
      );

      const forCustomers = () =>
        h.div.class("columns columns-l").children(
          may("billing") &&
            Brief(h, words, unpaid, {
              title: own.unpaid,
              all: { label: own.allInvoices, href: CustomerRoute.Invoices.href() },
              empty: own.allPaid,
              what: ({ dueOn, id, number }) =>
                h.div(
                  h.a.attr("href", CustomerRoute.Invoice.href({ params: { id } })).children(number),
                  h.div.class("small faint").children((dueOn < words.today ? own.wasDue : own.due)(format.day(dueOn))),
                ),
              state: ({ balance }) => h.strong.class("number").children(format.money(balance)),
            }),
          Array.isReadonlyArrayNonEmpty(open) &&
            Brief(h, words, AsyncResult.success({ entries: open }), {
              title: own.quotes,
              all: { label: own.allQuotes, href: CustomerRoute.Quotes.href() },
              what: ({ id, subject, validUntil }) =>
                h.div(
                  h.a.attr("href", CustomerRoute.Quote.href({ params: { id } })).children(subject),
                  h.div.class("small faint").children(own.validUntil(format.day(validUntil))),
                ),
              state: ({ stage }) => QuoteBadge(h, words, stage),
            }),
          isEnding &&
            Brief(h, words, domains, {
              title: own.ending,
              all: { label: own.allDomains, href: CustomerRoute.Domains.href() },
              what: ({ expiresOn, id, name }) =>
                h.div(
                  h.a.attr("href", CustomerRoute.Domain.href({ params: { id } })).children(format.host(name)),
                  expiresOn !== null && h.div.class("small faint").children(Day(h, words, expiresOn)),
                ),
              state: ({ status }) => DomainBadge(h, words, status),
            }),
          may("services") &&
            Brief(h, words, services, {
              title: titles.Services,
              all: { label: own.allServices, href: CustomerRoute.Services.href() },
              empty: own.noServices,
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
              empty: own.noTickets,
              what: ({ lastReplyAt, number, subject }) =>
                h.div(
                  h.a.attr("href", CustomerRoute.Ticket.href({ params: { number } })).children(subject),
                  h.div.class("small faint").children(Moment(h, words, lastReplyAt)),
                ),
              state: ({ status }) => TicketBadge(h, words, status),
            }),
        );

      const latest = () =>
        Brief(h, words, news, {
          title: titles.News,
          all: { label: texts.content.news.all, href: CustomerRoute.News.href() },
          empty: texts.content.news.empty,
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
        const groups = Option.match(AsyncResult.value(front), { onNone: () => [], onSome: (found) => found.groups });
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
            h.section.class("wide stack").children(h.h2(titles.DomainSearch), SearchForm(h, words, store, {})),
          products: () =>
            Array.isReadonlyArrayNonEmpty(groups) &&
            h.section.class("wide stack").children(
              h.div
                .class("row-apart")
                .children(h.h2(own.offers), h.a.attr("href", CustomerRoute.Store.href()).children(own.allOffers)),
              h.div.class("columns").children(
                ...Array.map(groups, ({ headline, id, name, products, slug }) =>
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
          h.section.class("stack stack-l").children(
            h.div
              .class("stack")
              .children(
                page.title(h.h1),
                session === null
                  ? text === null
                    ? h.p(own.about(site.companyName))
                    : h.div.attr("lang", foreign(words, text)).children(Prose(h, text.text))
                  : h.p(own.hello(session.as._tag === "Contact" ? session.as.name : session.name)),
              ),
            Array.isReadonlyArrayNonEmpty(trouble) &&
              Brief(h, words, AsyncResult.success({ entries: trouble }), {
                title: own.issues,
                all: mayRead(site.networkReaders, session !== null)
                  ? { label: titles.Status, href: CustomerRoute.Status.href() }
                  : { label: titles.Services, href: CustomerRoute.Services.href() },
                what: ({ id, startsAt, title }) =>
                  h.div(
                    h.span.attr("lang", foreign(words, title)).children(title.text),
                    h.div.class("small faint").children(Moment(h, words, startsAt)),
                    isOwn(id) && h.div.class("small").children(texts.content.status.own),
                  ),
                state: ({ status }) => IssueBadge(h, words, status),
              }),
            ...(session === null
              ? [written !== null && forVisitors(written)]
              : [forCustomers(), h.div.class("columns columns-l").children(latest(), help())]),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListUnpaid.layer,
      ListOffers.layer,
      ListRunning.layer,
      ListEnding.layer,
      ListRequests.layer,
      ShowStart.layer,
      ListNews.layer,
      ListIssues.layer,
      ListServiceIssues.layer,
      ShowFront.layer,
      ListExtensions.layer,
    ]),
  );
