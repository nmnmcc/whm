/** One report: what its figures add up to, a picture where it says more, all of them as a table, and as a file. */
import { Array, Option, Record, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Bars, Columns } from "#components/Chart";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { SpanViews } from "#components/SpanViews";
import { type Column, Table } from "#components/Table";
import { Words } from "#components/Words";
import { type Cell, type ColumnName, mostRows, reports } from "#domain/Reports";
import { addressIn } from "#domain/Site";
import { before, spanOf } from "#domain/Spans";
import { cellText } from "#localization/Cells";

import { Change } from "../../Change.ts";
import { addresses, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  asCell,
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
            return Change(h, words, texts, { now: value, before: was });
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

      /** The month that is not over yet, which grows from day to day. */
      const isNow = (category: Cell) =>
        category._tag === "Month" && String.startsWith(String.slice(0, 7)(words.today))(category.value);
      const drawn = (picture: Picture) => {
        const { categories, currency, isCut, series } = picture;
        const inUnits = (value: number) =>
          written(asCell({ currency, value: Math.round(value * 10 ** (currency?.decimals ?? 0)) }));
        // Each column has a picture of its own, so that no legend has to say which bar is which.
        return h.section.class("charts").children(
          ...Array.map(series, ({ column, values }) => {
            const title =
              currency === null ? report.column[column] : own.chart.inCurrency(report.column[column], currency.code);
            return (isUpright(picture) ? Columns : Bars)(
              h,
              title,
              Array.map(Array.zip(categories, values), ([category, value]) => ({
                label: category._tag === "Month" ? format.monthAndYear(category.value) : written(category),
                value,
                written: inUnits(value),
                isHot: isNow(category),
              })),
            ).key(column);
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
                  href: addressIn(visit.site, addresses.reports.file({ params, query: search })),
                }).attrs({ rel: "external", download: "" }),
              ],
            }),
            h.div
              .class("stack stack-s")
              .children(
                isDated &&
                  SpanViews(h, { props: { span, from: search.from, until: search.until, today: words.today } }),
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
