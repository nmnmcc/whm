/** The books month by month, with files for an accountant: a journal for any program, and a batch for DATEV. */
import { Array, Option, Schema, String } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Front } from "#components/Front";
import { Lines } from "#components/Lines";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Panes } from "#components/Panes";
import { Head } from "#components/Record";
import { Empty, type Mood, Status } from "#components/Show";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { type BooksState, type BooksYear, stateOf } from "#domain/Books";
import { spanOfMonth } from "#domain/Spans";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { BooksFiles } from "./BooksFiles.ts";
import { BooksMonth } from "./BooksMonth.ts";
import { RevenueAccount } from "./RevenueAccount.ts";

class GetYear extends UiHttpApi.QueryService<GetYear>()("staff/GetBooksYear", {
  ...queries,
  group: "reports",
  endpoint: "booksYear",
}) {}

const moods = {
  unplaced: "bad",
  running: "quiet",
  changed: "warn",
  open: "info",
  handed: "good",
} as const satisfies Record<BooksState, Mood>;

/** The years of the books, the latest first. */
const yearsOf = ({ first, year }: BooksYear, today: string) =>
  Array.reverse(Array.range(Math.min(Number(first ?? year), Number(year)), Number(String.slice(0, 4)(today))));

const Message = UiSchema.TaggedEnum({ Finished: {} });

const { Books: address } = Router.navigable(StaffRoute);

export const Books = Html.component({
  name: "Books",
  props: Schema.Struct({ route: StaffRoute.subset(["Books"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    year: {
      query: GetYear,
      args: ({
        props: {
          route: {
            search: { month, year = month === undefined ? undefined : String.slice(0, 4)(month) },
          },
        },
      }) => ({ query: year === undefined ? {} : { year } }),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Finished: ($) => {
        const { month } = $.props.route.search;
        return $.run(address.push({ search: month === undefined ? {} : { month } }).pipe(Command.asNoop));
      },
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, today } = words;
      const { books: own } = texts.reports;
      const title = texts.titles.Books;
      const { before, country, do: doing, from, month, only, rate, until } = h.props.route.search;

      return LoadedPage(h, words, h.queries.year, (found) => {
        const { isSetUp, months, year } = found;
        const years = yearsOf(found, today);
        const shown = month ?? Option.getOrUndefined(Option.map(Array.head(months), (latest) => latest.month));
        const here = month === undefined ? {} : { month };
        const back = StaffRoute.Books.href({ search: here });
        const isSettling = doing === "account" && rate !== undefined && visit.may("settings.change");
        return Page(h, {
          props: { title },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                actions: [
                  visit.sees("Settings") &&
                    LinkButton(h, {
                      label: isSetUp ? own.accounts : own.setUp,
                      icon: "settings",
                      href: StaffRoute.Settings.href({ params: { section: "books" } }),
                    }),
                  isSetUp &&
                    LinkButton(h, {
                      label: own.byDays,
                      icon: "calendar",
                      href: StaffRoute.Books.href({
                        search: { ...here, do: "days", ...(shown === undefined ? {} : spanOfMonth(shown)) },
                      }),
                    }),
                ],
              }),
              !isSetUp && h.div.class("notice").children(own.notSetUp),
              years.length > 1 &&
                Views(
                  h,
                  own.years,
                  Array.map(years, (one) => ({
                    label: `${one}`,
                    isCurrent: `${one}` === year,
                    href: StaffRoute.Books.href({ search: { year: `${one}` } }),
                  })),
                ),
              shown === undefined
                ? Empty(h, { text: own.empty, add: null })
                : Panes(h, {
                    isEarly: true,
                    isSlim: true,
                    isOffered: month === undefined,
                    back: { label: title, href: StaffRoute.Books.href({ search: { year } }) },
                    list: () =>
                      Lines(
                        h,
                        own.months,
                        Array.map(months, (one) => {
                          const state = stateOf(one, today);
                          return {
                            key: one.month,
                            name: format.monthAndYear(spanOfMonth(one.month).from),
                            about: own.count(format.count(one.entries)),
                            href: StaffRoute.Books.href({ search: { month: one.month } }),
                            isCurrent: one.month === shown,
                            end: Status(h, moods[state], own.states[state]),
                          };
                        }),
                      ),
                    entry: BooksMonth(h, {
                      key: shown,
                      props: {
                        month: shown,
                        ...(only === undefined ? {} : { only }),
                        ...(before === undefined ? {} : { before }),
                      },
                    }),
                  }),
              Front(h, {
                props: {
                  name: "do",
                  title: doing === "days" && isSetUp ? own.byDays : isSettling ? own.revenue : null,
                },
                slots: {
                  form:
                    doing === "days" && isSetUp
                      ? BooksFiles(h, {
                          key: "days",
                          props: { ...(from === undefined ? {} : { from }), ...(until === undefined ? {} : { until }) },
                        })
                      : isSettling
                        ? RevenueAccount(h, {
                            key: "account",
                            props: { rate, country: country ?? null, back },
                            onEmit: { Finished: () => Message.Finished() },
                          })
                        : null,
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide(GetYear.layer));
