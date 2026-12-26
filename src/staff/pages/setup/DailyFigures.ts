/** How the daily work went the last time, and when it begins again, beside the rules for it. */
import { DateTime, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Figures, Part } from "#components/Record";
import { Moment, Status } from "#components/Show";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetDailyPlan } from "../logs/Daily.ts";

class GetDailyLatest extends UiHttpApi.QueryService<GetDailyLatest>()("staff/GetDailyLatest", {
  ...queries,
  group: "logs",
  endpoint: "dailyLatest",
}) {}

export const DailyFigures = Html.component({
  name: "DailyFigures",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    latest: { query: GetDailyLatest, args: () => ({}) },
    plan: { query: GetDailyPlan, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { daily: own } = texts.logs;
      const { format } = words;
      const latest = Option.getOrNull(AsyncResult.value(h.queries.latest));
      const nextAt = Option.map(AsyncResult.value(h.queries.plan), (plan) => plan.nextAt);
      return Part(
        h,
        {
          title: own.last,
          more: h.a.attr("href", StaffRoute.DailyTasks.href()).children(own.parts),
        },
        Figures(h, [
          [
            own.last,
            latest === null || latest.run.beganAt === null
              ? own.never
              : h.a
                  .attr("href", StaffRoute.DailyRun.href({ params: { id: latest.run.id } }))
                  .children(Moment(h, words, latest.run.beganAt)),
          ],
          [
            own.took,
            latest === null || latest.run.beganAt === null || latest.run.endedAt === null
              ? null
              : format.duration(DateTime.distance(latest.run.beganAt, latest.run.endedAt)),
          ],
          [
            texts.setup.state,
            latest === null
              ? null
              : latest.run.progress !== "over"
                ? Status(h, "warn", own.progress[latest.run.progress])
                : latest.run.failed > 0
                  ? Status(h, "bad", own.failedCount(format.count(latest.run.failed)))
                  : Status(h, "good", own.ended),
          ],
          [own.next, Option.getOrNull(Option.map(nextAt, (at) => Moment(h, words, at)))],
        ]),
      );
    },
  })
  .pipe(Component.provide([GetDailyLatest.layer, GetDailyPlan.layer]));
