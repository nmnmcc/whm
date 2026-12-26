/** Another report about the same matter: its first rows, or what is drawn of it, and the way to all of it. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { ReportName, reports } from "#domain/Reports";
import { Span } from "#domain/Spans";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { courseOf, monthFrom, picturesOf } from "./Figures.ts";
import { Drawing, ReportTable } from "./ReportTable.ts";

export class GetReport extends UiHttpApi.QueryService<GetReport>()("staff/GetReport", {
  ...queries,
  group: "reports",
  endpoint: "get",
}) {}

/** More rows than this have a page of their own. */
const mostShown = 10;

export const ReportPart = Html.component({
  name: "ReportPart",
  props: Schema.Struct({
    name: ReportName,
    look: Schema.Literals(["picture", "table"]),
    /** The report of the page, to which a month that is drawn leads. */
    of: ReportName,
    /** The days that the page is about. A page about the present has none. */
    span: Schema.NullOr(Span),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    report: {
      query: GetReport,
      args: ({ props: { look, name, span }, reads: { words } }) => ({
        params: { name },
        query:
          span === null || reports[name].span === null
            ? {}
            : ((look === "picture" ? courseOf(name, span, words.today) : undefined) ?? span),
      }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { report, reports: own } = texts;
      const { look, name, of, span } = h.props;
      const search = span === null || reports[name].span === null ? {} : span;
      const { format, messages, today } = words;
      return Part(
        h,
        {
          title: report.report[name].title,
          more: Option.match(AsyncResult.value(h.queries.report), {
            onNone: () => null,
            onSome: ({ isComplete, rows }) =>
              rows.length > 0 &&
              h.a
                .class("small")
                .attr("href", StaffRoute.Report.href({ params: { name }, search }))
                .children(
                  look === "table"
                    ? own.all(`${format.number(rows.length)}${isComplete ? "" : "+"}`)
                    : messages.common.all,
                ),
          }),
        },
        // A page about the present says of which days a part is that is about some. In a picture each month has its name.
        look === "table" &&
          span === null &&
          Option.match(Option.flatMapNullishOr(AsyncResult.value(h.queries.report), Struct.get("period")), {
            onNone: () => null,
            onSome: (period) => h.p.class("faint").children(format.span(period)),
          }),
        Loaded(h, words, h.queries.report, ({ isComplete, rows }) => {
          const pictures = look === "picture" && isComplete ? picturesOf(name, rows) : [];
          if ((look === "picture" ? pictures : rows).length === 0) {
            return h.p.class("faint").children(own.empty);
          }
          return look === "picture"
            ? h.div.class("stack").children(
                ...Array.map(pictures, (picture) =>
                  Drawing(h, h.reads, picture, {
                    hot: span?.until ?? today,
                    leadsTo: (month) =>
                      StaffRoute.Report.href({ params: { name: of }, search: monthFrom(month, today) }),
                  }).key(picture.currency?.code ?? ""),
                ),
              )
            : ReportTable(h, h.reads, name, { isComplete: true, rows: Array.take(rows, mostShown) });
        }),
      );
    },
  })
  .pipe(Component.provide(GetReport.layer));
