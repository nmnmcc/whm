/** One report: what its figures add up to, a picture where it says more, all of them as a table and as a file, and what belongs to it. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { SpanViews } from "#components/SpanViews";
import { Words } from "#components/Words";
import type { CalendarDate } from "#domain/CalendarDate";
import { type ColumnName, reports, totals } from "#domain/Reports";
import { addressIn } from "#domain/Site";
import { before, type Span, spanOf } from "#domain/Spans";

import { Change } from "../../Change.ts";
import { addresses } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { needs } from "./Dispatches.ts";
import { DispatchForm } from "./DispatchForm.ts";
import {
  asCell,
  courseOf,
  type Figure,
  isSaidBefore,
  isTelling,
  monthFrom,
  picturesOf,
  type Row,
  shapeOf,
  sumsOf,
} from "./Figures.ts";
import { GetReport, ReportPart } from "./ReportPart.ts";
import { Drawing, ReportTable, writtenIn } from "./ReportTable.ts";

/** The days that the page is about. A report about the present has none. */
const daysOf = (
  { params: { name }, search }: Extract<StaffRoute, { readonly _tag: "Report" }>,
  today: CalendarDate,
): Span | null => {
  const { span } = reports[name];
  return span === null ? null : spanOf(search, today, span);
};

const Message = UiSchema.TaggedEnum({ Sent: {} });

/** Where all stands that goes out regularly. */
const { Reports: list } = Router.navigable(StaffRoute);

export const Report = Html.component({
  name: "Report",
  props: Schema.Struct({ route: StaffRoute.subset(["Report"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    report: {
      query: GetReport,
      args: ({ props: { route } }) => ({ params: route.params, query: Struct.omit(route.search, ["do"]) }),
    },
    /** The same about the time before, to compare its sums with. */
    earlier: {
      query: GetReport,
      args: ({ props: { route }, reads: { words } }) => {
        const span = daysOf(route, words.today);
        return span !== null && Array.isReadonlyArrayNonEmpty(totals[route.params.name])
          ? { params: route.params, query: before(span) }
          : undefined;
      },
    },
    /** The months around, if the page is about too few of them to draw. */
    course: {
      query: GetReport,
      args: ({ props: { route }, reads: { words } }) => {
        const span = daysOf(route, words.today);
        const query = span === null ? undefined : courseOf(route.params.name, span, words.today);
        return query === undefined ? undefined : { params: route.params, query };
      },
    },
  },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.run(list.push({}).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, today } = words;
      const { report, reports: own } = texts;
      const { route } = h.props;
      const { params } = route;
      const { do: doing, ...search } = route.search;
      const { name } = params;
      const maySend = visit.may(needs);
      const isSending = maySend && doing === "send";
      const { more = [] } = shapeOf(name);
      const summed = totals[name];
      const span = daysOf(route, today);
      const written = writtenIn(h.reads);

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

      const sums = (rows: ReadonlyArray<Row>) =>
        h.ul.class("tiles").children(
          ...Array.map(summed, (column) =>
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

      const drawn = (rows: ReadonlyArray<Row>) => {
        const pictures = Array.filter(picturesOf(name, rows), isTelling);
        if (pictures.length === 0) return null;
        return h.div.class(pictures.length > 1 ? "columns columns-l" : "stack").children(
          ...Array.map(pictures, (picture) =>
            Drawing(h, h.reads, picture, {
              hot: span?.until ?? today,
              leadsTo: (month) => StaffRoute.Report.href({ params, search: monthFrom(month, today) }),
            }).key(picture.currency?.code ?? ""),
          ),
        );
      };

      const isDrawnAround = span !== null && courseOf(name, span, today) !== undefined;
      const around = Option.filter(AsyncResult.value(h.queries.course), ({ isComplete }) => isComplete);

      return Page(h, {
        props: { title: report.report[name].title },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              about: report.report[name].about,
              actions: [
                LinkButton(h, {
                  label: own.download,
                  icon: "download",
                  href: addressIn(visit.site, addresses.reports.file({ params, query: search })),
                }).attrs({ rel: "external", download: "" }),
                maySend &&
                  LinkButton(h, {
                    label: own.sending.open,
                    icon: "schedule",
                    href: StaffRoute.Report.href({ params, search: { ...search, do: "send" } }),
                  }),
              ],
            }),
            h.div.class("stack stack-s").children(
              span !== null &&
                SpanViews(h, {
                  props: {
                    span,
                    today,
                    from: search.from,
                    until: search.until,
                    preset: reports[name].span ?? undefined,
                  },
                }),
              h.p
                .class("faint")
                .children(
                  span === null ? own.present(format.day(today)) : format.span(span),
                  span !== null && Option.isSome(earlier) && [" ", own.change.against(format.span(before(span)))],
                ),
            ),
            Loaded(h, words, h.queries.report, ({ isComplete, rows }) =>
              h.div.class("stack stack-l").children(
                isComplete && Array.isReadonlyArrayNonEmpty(summed) && rows.length > 0 && sums(rows),
                isDrawnAround
                  ? Option.match(around, {
                      onNone: () => null,
                      onSome: (course) => drawn(course.rows),
                    })
                  : isComplete && drawn(rows),
                !(isComplete && isSaidBefore(name, rows)) && ReportTable(h, h.reads, name, { isComplete, rows }),
              ),
            ),
            ...Array.map(
              Array.filter(
                Array.map(more, (beside) => Array.filter(beside, (part) => visit.may(`reports.${part.name}`))),
                Array.isReadonlyArrayNonEmpty,
              ),
              (beside, index) =>
                h.div
                  .key(`${index}`)
                  .class(beside.length > 1 ? "columns columns-l" : "stack")
                  .children(
                    ...Array.map(beside, (part) =>
                      ReportPart(h, { key: part.name, props: { ...part, of: name, span } }),
                    ),
                  ),
            ),
            Front(h, {
              props: { name: "do", title: isSending ? own.sending.open : null },
              slots: {
                form: isSending
                  ? DispatchForm(h, {
                      props: {
                        known: null,
                        reports: [name],
                        exports: [],
                        back: StaffRoute.Report.href({ params, search }),
                      },
                      onEmit: { Finished: () => Message.Sent() },
                    })
                  : null,
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(GetReport.layer));
