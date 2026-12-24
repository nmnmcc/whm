/** What came in today, in this month and in this year, beside what had come in by the same time before. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { Earned } from "#domain/Reports";

import { Change } from "../../Change.ts";
import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Tile } from "../../Tile.ts";

class GetIncome extends UiHttpApi.QueryService<GetIncome>()("staff/GetIncome", {
  ...queries,
  group: "overview",
  endpoint: "income",
}) {}

export const Income = Html.component({
  name: "Income",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { income: { query: GetIncome, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { overview: own, report } = texts;
      const spans = [
        { span: "today", label: own.today },
        { span: "month", label: own.month },
        { span: "year", label: own.year },
      ] as const;
      return Loaded(h, words, h.queries.income, ({ currencies, isConverted, total }) =>
        h.div.class("stack").children(
          h.ul.class("tiles").children(
            ...Array.map(spans, ({ label, span }) => {
              const { before, now } = total[span];
              return h.li.key(span).children(
                Tile(h, {
                  label,
                  value: format.money(now),
                  beside: Change(h, words, texts, { now: now.amount, before: before.amount }),
                }),
              );
            }),
          ),
          h.p.class("faint small").children(own.compared),
          isConverted && h.p.class("faint small").children(report.converted),
          isConverted &&
            Table(h, words, {
              rows: currencies,
              key: ({ month }) => month.now.currency.code,
              empty: { add: null },
              columns: [
                { name: report.column.currency, cell: ({ month }) => format.currency(month.now.currency.code) },
                ...Array.map(spans, ({ label, span }) => ({
                  name: label,
                  cell: (earned: Earned) => format.money(earned[span].now),
                  isNumber: true,
                })),
              ],
            }),
          h.p(
            h.a
              .attr("href", StaffRoute.Report.href({ params: { name: "income" } }))
              .children(report.report.income.title),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide(GetIncome.layer));
