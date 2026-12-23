/** What the staff did on a day, the latest first. */
import { Array, DateTime, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterDay, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { activityText } from "../logs/ActivityText.ts";
import { ListAssignees } from "../planning/Assignees.ts";
import { Shelves } from "./Shelves.ts";

class ListDone extends UiHttpApi.QueryService<ListDone>()("staff/ListDone", {
  ...queries,
  group: "planning",
  endpoint: "queueDone",
}) {}

export const Done = Html.component({
  name: "Done",
  props: Schema.Struct({ route: StaffRoute.subset(["Done"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    done: { query: ListDone, args: ({ props: { route } }) => ({ query: route.search }) },
    colleagues: { query: ListAssignees, args: () => ({ query: {} }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { queue: own } = texts.overview;
      const { actorKind } = words.messages.vocabulary;
      const { route } = h.props;
      const { before, ...filter } = route.search;
      const colleagues = Option.getOrElse(AsyncResult.value(h.queries.colleagues), () => []);
      return Page(h, {
        props: { title: texts.titles.Done },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1) }),
            Shelves(h, { props: { route } }),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: filter.search }),
              FilterChoice({
                label: actorKind.admin,
                name: "adminId",
                value: filter.adminId,
                options: Array.map(colleagues, ({ id, name }) => ({ value: id, label: name })),
              }),
              FilterDay({ label: texts.logs.daily.day, name: "day", value: filter.day, usual: words.today }),
            ),
            Loaded(h, words, h.queries.done, (done) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: done.entries,
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    {
                      name: own.time,
                      cell: ({ createdAt }) =>
                        h.time.attr("datetime", DateTime.formatIso(createdAt)).children(words.format.time(createdAt)),
                    },
                    { name: own.action, cell: ({ activity }) => activityText({ texts, words }, activity) },
                    {
                      name: texts.titles.Customer,
                      cell: ({ customer }) => customer !== null && CustomerLink(h, words, visit, customer),
                    },
                    { name: actorKind.admin, cell: ({ name }) => name ?? actorKind.admin },
                  ],
                }),
                Pager(h, words, before, nextOf(done), (more) =>
                  StaffRoute.Done.href({ search: { ...filter, ...more } }),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListDone.layer, ListAssignees.layer]));
