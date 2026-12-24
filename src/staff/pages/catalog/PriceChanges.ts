/** The changes of prices, the newest first: what costs what from when on, and what that brings in. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Day, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { stateViews } from "../../States.ts";
import { Texts } from "../../Texts.ts";
import { changeOf, PriceChangeBadge, pricesOf, subjectOf } from "./Repricing.ts";

const group = "priceChanges";

class ListPriceChanges extends UiHttpApi.QueryService<ListPriceChanges>()("staff/ListPriceChanges", {
  ...queries,
  group,
  endpoint: "list",
}) {}
class CountPriceChanges extends UiHttpApi.QueryService<CountPriceChanges>()("staff/CountPriceChanges", {
  ...queries,
  group,
  endpoint: "counts",
}) {}

export const PriceChanges = Html.component({
  name: "PriceChanges",
  props: Schema.Struct({ route: StaffRoute.subset(["PriceChanges"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    changes: { query: ListPriceChanges, args: ({ props: { route } }) => ({ query: route.search }) },
    counts: { query: CountPriceChanges, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { priceChange: own } = texts.sales;
      const { format } = words;
      const { before, state } = h.props.route.search;
      const only = state === undefined ? {} : { state };
      const add = { label: texts.titles.NewPriceChange, href: StaffRoute.NewPriceChange.href() };
      return Page(h, {
        props: { title: texts.titles.PriceChanges },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [Opening(h, { props: { ...add, look: "main", icon: "add" } })],
            }),
            Views(
              h,
              texts.sales.state,
              stateViews(words, {
                names: own.state,
                counts: Option.getOrElse(AsyncResult.value(h.queries.counts), () => ({})),
                now: state,
                href: (next) => StaffRoute.PriceChanges.href({ search: next === undefined ? {} : { state: next } }),
              }),
            ),
            Loaded(h, words, h.queries.changes, (changes) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: changes.entries,
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    {
                      name: own.of,
                      cell: (change) =>
                        h.a
                          .attr("href", StaffRoute.PriceChange.href({ params: { id: change.id } }))
                          .children(subjectOf(words, texts, change)),
                    },
                    { name: own.now, cell: (change) => pricesOf(words, change).now },
                    { name: own.next, cell: (change) => pricesOf(words, change).next },
                    {
                      name: texts.sales.state,
                      isShort: true,
                      cell: (change) => PriceChangeBadge(h, texts, change.state),
                    },
                    { name: own.day, cell: ({ day }) => Day(h, words, day) },
                    { name: own.count, isNumber: true, cell: ({ count }) => format.number(count) },
                    { name: own.unreached, isNumber: true, cell: ({ unreached }) => format.number(unreached) },
                    {
                      name: own.difference,
                      isNumber: true,
                      cell: ({ monthly }) => changeOf(words, monthly),
                    },
                  ],
                }),
                Pager(h, words, before, nextOf(changes), (more) =>
                  StaffRoute.PriceChanges.href({ search: { ...only, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListPriceChanges.layer, CountPriceChanges.layer]));
