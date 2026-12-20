/** Pictures of what was ordered and what came in, by days, months or years. */
import { Array, Option, pipe, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { Step } from "#domain/Arrangement";

import { BarChart, isWorthDrawing, type Picture } from "../../BarChart.ts";
import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetTrend extends UiHttpApi.QueryService<GetTrend>()("staff/GetTrend", {
  ...queries,
  group: "overview",
  endpoint: "trend",
}) {}

export const Trend = Html.component({
  name: "Trend",
  props: Schema.Struct({ step: Step }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { trend: { query: GetTrend, args: ({ props: { step } }) => ({ query: { step } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { overview: own, report } = texts;
      return h.div.class("stack").children(
        h.nav
          .class("tabs")
          .attr("aria-label", own.parts.trend)
          .children(
            ...Array.map(Step.literals, (step) =>
              h.a
                .key(step)
                .attrs({
                  href: StaffRoute.Overview.href({ search: { step } }),
                  "aria-current": step === h.props.step ? "page" : undefined,
                })
                .children(own.steps[step]),
            ),
          ),
        Loaded(h, words, h.queries.trend, ({ isConverted, points, step }) => {
          const currency = pipe(
            Array.head(points),
            Option.match({ onNone: () => "", onSome: ({ income }) => income.currency.code }),
          );
          const pictures: ReadonlyArray<Picture> = [
            {
              title: own.ordersPer[step],
              step,
              values: Array.map(points, ({ from, orders }) => ({ from, value: orders, text: format.number(orders) })),
            },
            {
              title: own.incomePer[step](currency),
              step,
              values: Array.map(points, ({ from, income }) => ({
                from,
                value: income.amount / 10 ** income.currency.decimals,
                text: format.money(income),
              })),
            },
          ];
          const drawn = Array.filter(pictures, isWorthDrawing);
          return h.div
            .class("stack")
            .children(
              Array.isReadonlyArrayEmpty(drawn) && h.p.class("faint").children(own.undrawn),
              h.div
                .class("columns columns-l")
                .children(...Array.map(drawn, (each) => h.div.key(each.title).children(BarChart(h, words, each)))),
              isConverted && h.p.class("faint small").children(report.converted),
            );
        }),
      );
    },
  })
  .pipe(Component.provide(GetTrend.layer));
