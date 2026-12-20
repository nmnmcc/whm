/** The daily work: whether it is done every day, what it did, and having it done at once. */
import { Array, Number, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import type { DailyCount } from "#domain/DailyWork";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCounts } from "../overview/Counts.ts";

class ListDailyDays extends UiHttpApi.QueryService<ListDailyDays>()("staff/ListDailyDays", {
  ...queries,
  group: "logs",
  endpoint: "dailyDays",
}) {}
class OrderDaily extends UiHttpApi.CommandService<OrderDaily>()("staff/OrderDaily", {
  ...commands,
  group: "logs",
  endpoint: "orderDaily",
}) {}

const DailyButton = Action.make("DailyButton", Schema.Null, { command: OrderDaily, args: () => ({}) });

const sumOf = (counts: ReadonlyArray<DailyCount>, key: "done" | "failed"): number =>
  Number.sumAll(Array.map(counts, (count) => count[key]));

export const DailyWork = Html.component({
  name: "DailyWork",
  props: Schema.Struct({ route: StaffRoute.subset(["DailyWork"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    days: { query: ListDailyDays, args: ({ props }) => ({ query: props.route.search }) },
    counts: { query: GetCounts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { daily: own } = texts.logs;

      return Page(h, {
        props: { title: texts.titles.DailyWork },
        view: (page) =>
          h.section.class("stack-l stack").children(
            h.div.class("stack").children(
              page.title(h.h1),
              Loaded(h, words, h.queries.counts, ({ daily }) =>
                h.div(daily.isLate && h.p.class("notice notice-bad").children(own.late)),
              ),
              h.p(own.about),
              visit.may("settings") &&
                DailyButton(h, { props: { subject: null, label: own.order, success: own.ordered } }),
            ),
            h.section.class("stack").children(
              h.h2(own.days),
              Loaded(h, words, h.queries.days, (days) =>
                h.div.class("stack").children(
                  Table(h, words, {
                    rows: days.entries,
                    key: ({ day }) => day,
                    empty: own.none,
                    columns: [
                      {
                        name: own.day,
                        cell: ({ day }) =>
                          h.a.attr("href", StaffRoute.DailyDay.href({ params: { day } })).children(format.day(day)),
                      },
                      {
                        name: own.ended,
                        cell: ({ endedAt }) =>
                          endedAt === null ? Badge(h, "quiet", own.under) : Moment(h, words, endedAt),
                      },
                      {
                        name: own.done,
                        cell: ({ counts }) => format.number(sumOf(counts, "done")),
                        isNumber: true,
                        needsName: true,
                      },
                      {
                        name: own.failed,
                        cell: ({ counts }) => {
                          const failed = sumOf(counts, "failed");
                          return failed > 0 ? Badge(h, "bad", format.number(failed)) : format.number(failed);
                        },
                        isNumber: true,
                        needsName: true,
                      },
                    ],
                  }),
                  Pager(
                    h,
                    words,
                    h.props.route.search.before,
                    nextOf({ ...days, entries: Array.map(days.entries, ({ day }) => ({ id: day })) }),
                    (search) => StaffRoute.DailyWork.href({ search }),
                  ),
                ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListDailyDays.layer, OrderDaily.layer, GetCounts.layer]));
