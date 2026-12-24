/** The help: its categories and what is read the most, or what somebody has looked for, also in their own tickets. */
import { Array, type DateTime, Option, Order, pipe, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Find } from "#components/Find";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { foreign } from "#components/Prose";
import { Beside, Head, Part } from "#components/Record";
import { Rows, Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { type ArticleEntry, FindingKind } from "#domain/Content";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListTickets } from "../support/Queries.ts";
import { Hours } from "./Hours.ts";
import { Missed } from "./Missed.ts";
import { ArticleLink, Changed, articlesOf, amountIn, FileLink, ReadSections, sizeOf, Topics } from "./Sections.ts";

class FindArticles extends UiHttpApi.QueryService<FindArticles>()("customer/FindArticles", {
  ...queries,
  group: "content",
  endpoint: "search",
}) {}

/** What the address asks for. */
const soughtIn = ({ search = "" }: { readonly search?: string | undefined }) =>
  Option.getOrUndefined(Option.liftPredicate(String.trim(search), String.isNonEmpty));

/** Fewer articles than these are all seen at a glance. */
const many = 10;
const few = 5;

const mostRead = <A extends ArticleEntry>(articles: ReadonlyArray<A>): ReadonlyArray<A> =>
  pipe(
    articles,
    Array.filter(({ views }) => views > 0),
    Array.sortWith(({ views }) => views, Order.flip(Order.Number)),
    Array.take(few),
  );

/** Something that was found, as a row of the results. */
interface Finding {
  readonly id: string;
  readonly name: View.Content<never>;
  readonly sort: string;
  readonly category: View.Content<never>;
  readonly at: DateTime.Utc;
}

export const Help = Html.component({
  name: "Help",
  props: Schema.Struct({ route: CustomerRoute.subset(["Help"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    sections: {
      query: ReadSections,
      args: ({ props: { route }, reads: { words } }) =>
        soughtIn(route.search) === undefined ? { query: { language: words.language } } : undefined,
    },
    found: {
      query: FindArticles,
      args: ({ props: { route }, reads: { words } }) => {
        const search = soughtIn(route.search);
        return search === undefined ? undefined : { query: { search, language: words.language } };
      },
    },
    tickets: {
      query: ListTickets,
      args: ({ props: { route }, reads: { visit } }) => {
        const search = soughtIn(route.search);
        return search === undefined || visit.session === null || !mayAccess(visit.session, "support")
          ? undefined
          : { query: { search } };
      },
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { help: own } = texts.content;
      const { kind: only } = h.props.route.search;
      const sought = soughtIn(h.props.route.search);
      const hasTickets = visit.session !== null && mayAccess(visit.session, "support");
      const tickets = Option.match(AsyncResult.value(h.queries.tickets), {
        onNone: Array.empty,
        onSome: ({ entries }) => entries,
      });

      const topics = () =>
        Loaded(h, words, h.queries.sections, (sections) => {
          if (Array.isReadonlyArrayEmpty(sections)) return h.p.class("empty").children(own.empty);
          const all = Array.flatMap(sections, (section) =>
            Array.map(articlesOf(section), (article) => ({ ...article, category: section.name })),
          );
          const first = all.length < many ? [] : mostRead(all);
          return h.div.class("stack stack-l").children(
            h.div.class("shelves").children(
              ...Array.map(sections, (section) => {
                const { id, name } = section;
                const articles = articlesOf(section);
                const read = mostRead(articles);
                return h.section
                  .key(id)
                  .class("stack")
                  .children(
                    h.div.class("row-apart").children(
                      h.h2.attr("lang", foreign(words, name)).children(name.text),
                      h.a
                        .class("small")
                        .attr("href", CustomerRoute.HelpCategory.href({ params: { id } }))
                        .children(own.all(format.number(amountIn(section)))),
                    ),
                    h.ul
                      .class("lines")
                      .children(
                        ...Array.map(
                          Array.take([...read, ...Array.filter(articles, (each) => !Array.contains(read, each))], few),
                          (article) => h.li.key(article.id).children(ArticleLink(h, words, article)),
                        ),
                      ),
                  );
              }),
            ),
            h.div.class("only-narrow").children(Part(h, { title: own.topics }, Topics(h, h.reads, sections))),
            Beside(
              h,
              [Hours(h, {})],
              Array.isReadonlyArrayNonEmpty(first) &&
                Part(
                  h,
                  { title: own.mostRead },
                  Rows(h, words, {
                    rows: first,
                    key: ({ id }) => id,
                    columns: [
                      { name: own.kind.articles, cell: (article) => ArticleLink(h, words, article) },
                      {
                        name: own.category,
                        cell: ({ category }) => h.span.attr("lang", foreign(words, category)).children(category.text),
                      },
                      { name: own.changed, cell: ({ updatedAt }) => Changed(h, words, updatedAt) },
                      { name: own.views, isNumber: true, cell: ({ views }) => format.number(views) },
                    ],
                  }),
                ),
            ),
          );
        });

      const results = (search: string) =>
        Loaded(h, words, h.queries.found, ({ articles, downloads }) => {
          const found: Record<FindingKind, ReadonlyArray<Finding>> = {
            articles: Array.map(articles, ({ category, id, title, updatedAt }) => ({
              id,
              name: ArticleLink(h, words, { id, title }),
              sort: own.kind.article,
              category: h.span.attr("lang", foreign(words, category)).children(category.text),
              at: updatedAt,
            })),
            files: Array.map(downloads, (file) => ({
              id: file.id,
              name: FileLink(h, h.reads, file),
              sort: own.fileOf(sizeOf(h.reads, file)),
              category: h.span.attr("lang", foreign(words, file.category)).children(file.category.text),
              at: file.updatedAt,
            })),
            tickets: Array.map(tickets, ({ id, lastReplyAt, number, subject }) => ({
              id,
              name: h.a.attr("href", CustomerRoute.Ticket.href({ params: { number } })).children(subject),
              sort: own.kind.ticket,
              category: h.span(number),
              at: lastReplyAt,
            })),
          };
          const kinds = Array.filter(FindingKind.literals, (kind) => hasTickets || kind !== "tickets");
          const all = Array.flatMap(kinds, (kind) => found[kind]);
          const view = (label: string, kind: FindingKind | undefined, count: number) => ({
            label,
            count: format.number(count),
            isCurrent: kind === only,
            href: CustomerRoute.Help.href({ search: { search, ...(kind === undefined ? {} : { kind }) } }),
          });
          return h.div.class("stack").children(
            Views(h, own.sort, [
              view(messages.common.any, undefined, all.length),
              ...Array.map(kinds, (kind) => view(own.kind[kind], kind, found[kind].length)),
            ]),
            Array.isReadonlyArrayEmpty([...articles, ...downloads]) &&
              Missed(h, { key: search, props: { search, language: words.language } }),
            Table(h, words, {
              rows: only === undefined ? all : found[only],
              key: ({ id }) => id,
              empty: { text: messages.common.notFound, add: null },
              columns: [
                { name: own.name, cell: ({ name }) => name },
                { name: own.sort, cell: ({ sort }) => sort },
                { name: own.category, cell: ({ category }) => category },
                { name: own.changed, cell: ({ at }) => Changed(h, words, at) },
              ],
            }),
          );
        });

      return Page(h, {
        props: { title: texts.titles.Help, isPrivate: sought !== undefined },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Opening(h, {
                  props: {
                    label: texts.titles.NewTicket,
                    href: CustomerRoute.NewTicket.href(),
                    look: "side",
                    icon: "add",
                  },
                }),
              ],
            }),
            Find(h, words, { address: CustomerRoute.Help.href(), label: own.search, sought: sought ?? "" }),
            sought === undefined ? topics() : results(sought),
          ),
      });
    },
  })
  .pipe(Component.provide([ReadSections.layer, FindArticles.layer, ListTickets.layer]));
