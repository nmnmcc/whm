/** At what wsctl itself has failed, by the codes that people were told. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { codeOf } from "#domain/Logs";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { NoEntries } from "./Log.ts";

class ListMistakes extends UiHttpApi.QueryService<ListMistakes>()("staff/ListMistakes", {
  ...queries,
  group: "logs",
  endpoint: "mistakes",
}) {}

export const Mistakes = Html.component({
  name: "Mistakes",
  props: Schema.Struct({ route: StaffRoute.subset(["Mistakes"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { mistakes: { query: ListMistakes, args: ({ props }) => ({ query: props.route.search }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { mistakes: own, when } = texts.logs;
      const { before, ...filter } = h.props.route.search;
      return Page(h, {
        props: { title: texts.titles.Mistakes },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: own.intro }),
            Filter(h, FilterText({ label: own.code, name: "search", value: filter.search })),
            Loaded(h, words, h.queries.mistakes, (mistakes) =>
              h.div.class("stack").children(
                Array.isReadonlyArrayNonEmpty(mistakes.entries)
                  ? Table(h, words, {
                      rows: mistakes.entries,
                      key: ({ id }) => id,
                      empty: { add: null },
                      columns: [
                        { name: own.code, cell: ({ trace }) => h.code(codeOf(trace)) },
                        { name: when, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                        { name: own.where, cell: ({ method, path }) => h.code(`${method} ${path}`) },
                        { name: own.trace, cell: ({ trace }) => h.code(trace) },
                      ],
                    })
                  : NoEntries(h, words, filter, "task_alt"),
                Pager(h, words, before, nextOf(mistakes), (more) =>
                  StaffRoute.Mistakes.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListMistakes.layer]));
