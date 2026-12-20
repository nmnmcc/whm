/** One report: its figures as a table, as a file, and where it says more, as a picture. */
import { Array, Option, pipe, Record, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterDay } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { type Column, Table } from "#components/Table";
import { Words } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import { Cell, type ColumnName, mostRows, reports } from "#domain/Reports";
import { addressIn } from "#domain/Site";
import { cellText } from "#localization/Cells";

import { BarChart, isWorthDrawing, type Picture, type StepValue } from "../../BarChart.ts";
import { addresses, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetReport extends UiHttpApi.QueryService<GetReport>()("staff/GetReport", {
  ...queries,
  group: "reports",
  endpoint: "get",
}) {}

type Row = ReadonlyArray<Cell>;
interface Numbered {
  readonly cells: Row;
  readonly index: number;
}

const numbered = (cells: Row, index: number): Numbered => ({ cells, index });

/** Kinds of cells that are numbers. */
const numeric: ReadonlyArray<string> = ["Count", "Decimal", "Money", "Rate"];

/** A cell as a length, which is all that a picture needs to know. */
const sizeOf = (cell: Cell): Option.Option<number> =>
  Cell.guards.Count(cell)
    ? Option.some(cell.value)
    : Cell.guards.Money(cell)
      ? Option.some(cell.value.amount / 10 ** cell.value.currency.decimals)
      : Option.none();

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
      const reading = { ...words, messages: { ...words.messages, modules: texts.modules, report } };

      const cellOf = (row: Row, column: ColumnName) =>
        pipe(
          Array.findFirstIndex(names, (each) => each === column),
          Option.flatMap((index) => Array.get(row, index)),
        );
      const monthly = (rows: ReadonlyArray<Row>, column: ColumnName): ReadonlyArray<StepValue> =>
        pipe(
          Array.map(rows, (row) =>
            Option.gen(function* () {
              const month = yield* Option.filter(cellOf(row, "month"), Cell.guards.Month);
              const cell = yield* cellOf(row, column);
              return { from: month.value, value: yield* sizeOf(cell), text: cellText(cell, reading) };
            }),
          ),
          Array.getSomes,
        );
      const picturesOf = (rows: ReadonlyArray<Row>): ReadonlyArray<Picture> =>
        Array.filter(
          name === "income"
            ? pipe(
                rows,
                Array.groupBy((row) =>
                  Option.match(cellOf(row, "currency"), {
                    onNone: () => "",
                    onSome: (cell) => cellText(cell, reading),
                  }),
                ),
                Record.toEntries,
                Array.map(([currency, ofCurrency]) => ({
                  title: own.chart.net(currency),
                  step: "month" as const,
                  values: monthly(ofCurrency, "net"),
                })),
              )
            : name === "customers"
              ? [
                  { title: own.chart.newCustomers, step: "month" as const, values: monthly(rows, "newCustomers") },
                  { title: own.chart.orders, step: "month" as const, values: monthly(rows, "orders") },
                ]
              : [],
          isWorthDrawing,
        );
      const shown = Array.map(
        Array.zip(names, Record.values<string, string>(columns)),
        ([column, kind], index): Column<Numbered, string> => ({
          name: report.column[column],
          isNumber: Array.contains(numeric, kind),
          cell: ({ cells }) =>
            Option.match(Array.get(cells, index), { onNone: () => "", onSome: (cell) => cellText(cell, reading) }),
        }),
      );

      const { title, about } = report.report[name];
      const asked = Option.getOrNull(Option.map(AsyncResult.value(h.queries.report), Struct.get("period")));
      return Page(h, {
        props: { title },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(about),
            isDated &&
              Filter(
                h,
                words,
                StaffRoute.Report.href({ params }),
                FilterDay(h, { label: own.from, name: "from", value: search.from ?? asked?.from }),
                FilterDay(h, { label: own.until, name: "until", value: search.until ?? asked?.until }),
              ),
            Loaded(h, words, h.queries.report, ({ isComplete, period, rows }) => {
              const lines: ReadonlyArray<Numbered> = Array.map(rows, numbered);
              // A part of the figures would make a wrong picture.
              const pictures = isComplete ? picturesOf(rows) : [];
              return h.div.class("stack").children(
                h.div.class("row-apart").children(
                  h.p(
                    period === null
                      ? own.present(format.day(words.today))
                      : format.period({ start: period.from, end: CalendarDate.addDays(period.until, 1) }),
                  ),
                  h.a
                    .class("button")
                    .attrs({
                      href: addressIn(visit.site, addresses.reports.file({ params, query: search })),
                      rel: "external",
                    })
                    .children(own.download),
                ),
                Array.isReadonlyArrayNonEmpty(pictures) &&
                  h.div
                    .class("columns columns-l")
                    .children(
                      ...Array.map(pictures, (each) => h.div.key(each.title).children(BarChart(h, words, each))),
                    ),
                Table(h, words, {
                  rows: lines,
                  key: ({ index }) => `${index}`,
                  isFixed: true,
                  columns: shown,
                }),
                !isComplete && h.p.class("notice").children(own.incomplete(format.number(mostRows))),
                Array.contains(names, "currency") && h.p.class("faint small").children(report.perCurrency),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(GetReport.layer));
