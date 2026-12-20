/** Pictures of what was ordered and what came in, by days, months or years. */
import { BarChart } from "@nmnmcc/material/extended/BarChart";
import { Array, Option, Schema, String, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { Amount } from "#domain/Amount";
import { Step } from "#domain/Arrangement";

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
      const { overview: own, report, reports } = texts;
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
          const currency = Option.map(Array.head(points), ({ income }) => income.currency);
          const named = { day: format.day, month: format.monthAndYear, year: String.slice(0, 4) }[step];
          const drawn = Array.filter(
            [
              {
                title: own.ordersPer[step],
                values: Array.map(points, Struct.get("orders")),
                written: format.number,
              },
              {
                title: own.incomePer[step](Option.match(currency, { onNone: () => "", onSome: Struct.get("code") })),
                values: Array.map(points, ({ income }) => income.amount / 10 ** income.currency.decimals),
                written: (value: number) =>
                  Option.match(currency, {
                    onNone: () => format.number(value),
                    onSome: (each) =>
                      format.money({ amount: Amount.make(Math.round(value * 10 ** each.decimals)), currency: each }),
                  }),
              },
            ],
            // One step alone, or nothing at all, makes no picture.
            ({ values }) => values.length > 1 && Array.some(values, (value) => value !== 0),
          );
          return h.div.class("stack").children(
            Array.isReadonlyArrayEmpty(drawn) && h.p.class("faint").children(own.undrawn),
            h.div.class("columns columns-l").children(
              ...Array.map(drawn, ({ title, values, written }) =>
                h.section
                  .key(title)
                  .class("card chart chart-one")
                  .children(
                    BarChart(h, {
                      key: title,
                      label: title,
                      title,
                      labels: Array.map(points, ({ from }) => named(from)),
                      series: [{ label: title, data: values }],
                      height: 280,
                      format: written,
                      locale: format.locale,
                      roleDescription: reports.chart.role,
                      legendLabel: reports.chart.legend,
                    }),
                  ),
              ),
            ),
            isConverted && h.p.class("faint small").children(report.converted),
          );
        }),
      );
    },
  })
  .pipe(Component.provide(GetTrend.layer));
