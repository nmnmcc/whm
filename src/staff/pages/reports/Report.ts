/** One report: what its figures add up to, a picture where it says more, all of them as a table, and as a file. */
import { LinkButton } from "@nmnmcc/material/Button";
import { BarChart } from "@nmnmcc/material/extended/BarChart";
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Option, Record, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { SpanChips } from "#components/SpanChips";
import { type Column, Table } from "#components/Table";
import { Words } from "#components/Words";
import { type Cell, type ColumnName, mostRows, reports } from "#domain/Reports";
import { addressIn } from "#domain/Site";
import { before, spanOf } from "#domain/Spans";
import { cellText } from "#localization/Cells";

import { addresses, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  asCell,
  changeOf,
  type Figure,
  isUpright,
  mostBars,
  type Picture,
  picturesOf,
  type Row,
  shapes,
  sumsOf,
} from "./Figures.ts";

class GetReport extends UiHttpApi.QueryService<GetReport>()("staff/GetReport", {
  ...queries,
  group: "reports",
  endpoint: "get",
}) {}

interface Numbered {
  readonly cells: Row;
  readonly index: number;
}

const numbered = (cells: Row, index: number): Numbered => ({ cells, index });

/** Kinds of cells that are numbers. */
const numeric: ReadonlyArray<string> = ["Count", "Decimal", "Money", "Rate"];

export const Report = Html.component({
  name: "Report",
  props: Schema.Struct({ route: StaffRoute.subset(["Report"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    report: {
      query: GetReport,
      args: ({ props: { route } }) => ({ params: route.params, query: route.search }),
    },
    /** The same about the time before, to compare its sums with. */
    earlier: {
      query: GetReport,
      args: ({ props: { route }, reads: { words } }) =>
        reports[route.params.name].isDated && Array.isReadonlyArrayNonEmpty(shapes[route.params.name].totals)
          ? { params: route.params, query: before(spanOf(route.search, words.today)) }
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { report, reports: own } = texts;
      const { params, search } = h.props.route;
      const { name } = params;
      const { columns, isDated } = reports[name];
      const names: ReadonlyArray<ColumnName> = Struct.keys(columns);
      const reading = { ...words, messages: { ...words.messages, report } };
      const written = (cell: Cell) => cellText(cell, reading, words.naming.modules);

      /** A part of the figures would make wrong sums, and a wrong picture. */
      const earlier = Option.filter(AsyncResult.value(h.queries.earlier), ({ isComplete }) => isComplete);

      const change = (column: ColumnName, { currency, value }: Figure) =>
        Option.match(earlier, {
          onNone: () => null,
          onSome: ({ rows }) => {
            const was = Option.match(
              Array.findFirst(sumsOf(name, rows, column), (sum) => sum.currency?.code === currency?.code),
              { onNone: () => 0, onSome: (sum) => sum.value },
            );
            return h.span.class("change faint").children(
              ...Option.match(changeOf(value, was), {
                onNone: () => [Icon(h, "trending_flat"), value === was ? own.change.same : own.change.fromNothing],
                onSome: ({ isMore, share }) => [
                  Icon(h, isMore ? "trending_up" : "trending_down"),
                  isMore ? own.change.more(format.rate(share)) : own.change.less(format.rate(share)),
                ],
              }),
            );
          },
        });

      const totals = (rows: ReadonlyArray<Row>) =>
        h.ul.class("tiles").children(
          ...Array.map(shapes[name].totals, (column) =>
            h.li
              .key(column)
              .class("tile")
              .children(
                h.span.class("faint").children(report.column[column]),
                ...Array.map(sumsOf(name, rows, column), (sum) =>
                  h.div
                    .key(sum.currency?.code ?? "")
                    .children(h.div.class("figure").children(written(asCell(sum))), change(column, sum)),
                ),
              ),
          ),
        );

      const drawn = (picture: Picture) => {
        const { categories, currency, isCut, series } = picture;
        const column = Array.join(
          Array.map(series, (each) => report.column[each.column]),
          " · ",
        );
        const title = currency === null ? column : own.chart.inCurrency(column, currency.code);
        const isFew =
          currency === null && Array.every(series, ({ values }) => Array.every(values, (value) => value < 4));
        return h.section.class("card chart", series.length === 1 && "chart-one").children(
          BarChart(h, {
            key: title,
            label: title,
            title,
            labels: Array.map(categories, (each) =>
              each._tag === "Month" ? format.monthAndYear(each.value) : written(each),
            ),
            series: Array.map(series, (each) => ({ label: report.column[each.column], data: each.values })),
            horizontal: !isUpright(picture),
            height: isUpright(picture) ? 280 : 56 + 40 * categories.length,
            // An axis has about five marks, which would stand between whole numbers if there are fewer of something.
            max: isFew ? 4 : undefined,
            format: (value) =>
              written(asCell({ currency, value: Math.round(value * 10 ** (currency?.decimals ?? 0)) })),
            locale: format.locale,
            roleDescription: own.chart.role,
            legendLabel: own.chart.legend,
          }),
          isCut && h.p.class("faint small").children(own.chart.largest(format.number(mostBars))),
        );
      };

      const shown = Array.map(
        Array.zip(names, Record.values<string, string>(columns)),
        ([column, kind], index): Column<Numbered, string> => ({
          name: report.column[column],
          isNumber: Array.contains(numeric, kind),
          cell: ({ cells }) => Option.match(Array.get(cells, index), { onNone: () => "", onSome: written }),
        }),
      );

      const { title, about } = report.report[name];
      const span = spanOf(search, words.today);
      return Page(h, {
        props: { title },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              about,
              actions: [
                LinkButton(h, {
                  label: own.download,
                  icon: "download",
                  color: "outlined",
                  href: addressIn(visit.site, addresses.reports.file({ params, query: search })),
                }).attrs({ rel: "external", download: "" }),
              ],
            }),
            h.div
              .class("stack stack-s")
              .children(
                isDated &&
                  SpanChips(h, { props: { span, from: search.from, until: search.until, today: words.today } }),
                h.p
                  .class("faint")
                  .children(
                    isDated ? format.span(span) : own.present(format.day(words.today)),
                    Option.isSome(earlier) && [" ", own.change.against(format.span(before(span)))],
                  ),
              ),
            Loaded(h, words, h.queries.report, ({ isComplete, rows }) => {
              const lines: ReadonlyArray<Numbered> = Array.map(rows, numbered);
              const pictures = isComplete ? picturesOf(name, rows) : [];
              return h.div.class("stack stack-l").children(
                isComplete && Array.isReadonlyArrayNonEmpty(shapes[name].totals) && rows.length > 0 && totals(rows),
                Array.isReadonlyArrayNonEmpty(pictures) &&
                  h.div
                    .class(pictures.length > 1 ? "columns columns-l" : "stack")
                    .children(...Array.map(pictures, drawn)),
                h.div.class("stack").children(
                  Table(h, words, {
                    rows: lines,
                    key: ({ index }) => `${index}`,
                    empty: { text: own.empty, add: null },
                    isFixed: true,
                    columns: shown,
                  }),
                  !isComplete && h.p.class("notice").children(own.incomplete(format.number(mostRows))),
                  Array.contains(names, "currency") &&
                    rows.length > 0 &&
                    h.p.class("faint small").children(report.perCurrency),
                ),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(GetReport.layer));
