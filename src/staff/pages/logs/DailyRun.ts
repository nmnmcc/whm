/** One time that the daily work was done: what each task did, for whom, and what became of that which failed. */
import { Array, Predicate, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Moment, Pager, Status } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { type DailyReport, type DailyRun as Run, inOrder } from "#domain/DailyWork";
import { DailyRunId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  causeText,
  DailyButton,
  isGoingOn,
  Lately,
  ObjectLink,
  often,
  OrderDaily,
  runTitle,
  startOf,
  subjectStatus,
  tookOf,
} from "./Daily.ts";
import { TroubleText } from "./TroubleText.ts";

class GetDailyRun extends UiHttpApi.QueryService<GetDailyRun>()("staff/GetDailyRun", {
  ...queries,
  group: "logs",
  endpoint: "dailyRun",
  refetchInterval: (result) => (AsyncResult.isSuccess(result) && isGoingOn(result.value.run) ? often : undefined),
}) {}

const { DailyRun: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Ordered: { id: DailyRunId } });

export const DailyRun = Html.component({
  name: "DailyRun",
  props: Schema.Struct({ route: StaffRoute.subset(["DailyRun"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    report: {
      query: GetDailyRun,
      args: ({ props: { route } }) => ({ params: route.params, query: route.search }),
    },
    /** What failed stands by itself, whatever is looked for among the rest. */
    failures: {
      query: GetDailyRun,
      args: ({ props: { route } }) => ({ params: route.params, query: { only: "failed" as const } }),
    },
  },
})
  .make({
    init: () => null,
    update: { Ordered: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { calls, daily: own } = texts.logs;
      const { id } = h.props.route.params;
      const { search } = h.props.route;

      const order = (label: string, tasks: Run["tasks"], look: "side" | "text") =>
        DailyButton(h, {
          props: { subject: tasks, label, look, success: own.ordered },
          onEmit: { Done: ({ result }) => Message.Ordered({ id: result }) },
        });

      const stateOf = ({ counts, run }: DailyReport) => {
        if (run.progress !== "over")
          return Status(h, run.progress === "broken_off" ? "bad" : "info", own.progress[run.progress]);
        if (run.failed > 0) return Status(h, "bad", own.failedCount(format.count(run.failed)));
        return Array.some(counts, ({ heldBack }) => heldBack !== null)
          ? Status(h, "warn", own.waits)
          : Status(h, "good", own.done);
      };

      const tasksOf = ({ counts, run }: DailyReport) =>
        Part(
          h,
          { title: own.parts },
          Table(h, words, {
            // Of all of the work, what there was nothing to do for is only in the way of the rest.
            rows:
              run.tasks === null
                ? Array.filter(counts, ({ done, failed, heldBack }) => done + failed > 0 || heldBack !== null)
                : counts,
            key: ({ task }) => task,
            empty: { text: run.progress === "over" ? own.nothing : own.nothingYet, add: null },
            columns: [
              {
                name: own.what,
                cell: ({ failed, heldBack, task }) =>
                  h.div(
                    h.a
                      .attr("href", StaffRoute.DailyTask.href({ params: { task } }))
                      .children(messages.vocabulary.dailyTask[task]),
                    heldBack !== null && h.div(Status(h, "warn", own.heldBack(format.number(heldBack)))),
                    failed + (heldBack ?? 0) > 0 && h.div(order(own.orderOne, [task], "text")),
                  ),
              },
              { name: own.done, cell: ({ done }) => format.number(done), isNumber: true },
              {
                name: own.failed,
                cell: ({ failed }) => (failed > 0 ? Status(h, "bad", format.number(failed)) : format.number(failed)),
                isNumber: true,
              },
              { name: own.took, cell: ({ took }) => format.duration(took), isNumber: true },
            ],
          }),
        );

      const objectsOf = ({ entries, run }: DailyReport) => {
        // What is done for many at once is only counted, so nothing may be left to tell.
        const isTold =
          entries.entries.length > 0 || Array.some([search.task, search.only, search.before], Predicate.isNotUndefined);
        return (
          isTold &&
          Part(
            h,
            { title: own.objects },
            Filter(
              h,
              FilterChoice({
                label: own.what,
                name: "task",
                value: search.task,
                options: Array.map(inOrder(run.tasks), (value) => ({
                  value,
                  label: messages.vocabulary.dailyTask[value],
                })),
              }),
              FilterChoice({
                label: calls.result,
                name: "only",
                value: search.only,
                options: [{ value: "failed", label: own.onlyFailed }],
              }),
            ),
            Table(h, words, {
              rows: entries.entries,
              key: (one) => one.id,
              empty: { text: messages.common.notFound, add: null },
              columns: [
                { name: own.subject, cell: ({ subject }) => subject && ObjectLink(h, words, visit, subject) },
                {
                  name: texts.titles.Customer,
                  cell: ({ subject }) => subject && CustomerLink(h, words, visit, subject.customer),
                },
                { name: own.what, cell: ({ task }) => messages.vocabulary.dailyTask[task] },
                { name: own.now, cell: ({ subject }) => subject && subjectStatus(words, subject) },
                {
                  name: calls.result,
                  isShort: true,
                  cell: ({ trouble }) =>
                    trouble === null ? Status(h, "good", own.done) : Status(h, "bad", own.failed),
                },
              ],
            }),
            Pager(h, words, search.before, nextOf(entries), (more) =>
              address.href({ params: { id }, search: { ...Struct.omit(search, ["before"]), ...more } }),
            ),
          )
        );
      };

      const failuresOf = ({ entries: { entries } }: DailyReport) =>
        entries.length > 0 &&
        Part(
          h,
          { title: own.failures },
          Table(h, words, {
            rows: entries,
            key: (one) => one.id,
            empty: { text: own.nothing, add: null },
            columns: [
              { name: own.what, cell: ({ task }) => messages.vocabulary.dailyTask[task] },
              { name: own.subject, cell: ({ subject }) => subject && ObjectLink(h, words, visit, subject) },
              { name: own.trouble, cell: ({ trouble }) => trouble && TroubleText(h, { texts, words }, trouble) },
              { name: own.since.tries, isNumber: true, cell: ({ later }) => format.number(later?.tries ?? 0) },
              { name: own.since.last, cell: ({ later }) => later && Moment(h, words, later.lastAt) },
              {
                name: own.since.name,
                cell: ({ later }) =>
                  later === null
                    ? Status(h, "quiet", own.since.none)
                    : later.isDone
                      ? Status(h, "good", own.since.done(causeText(h.reads, later.cause)))
                      : Status(h, "bad", own.since.failed(causeText(h.reads, later.cause))),
              },
            ],
          }),
        );

      const view = (report: DailyReport) => {
        const { run } = report;
        return Page(h, {
          props: { title: format.instant(startOf(run)) },
          view: (page) =>
            h.section.class("stack").children(
              Head(h, {
                title: page.title(h.h1),
                state: stateOf(report),
                about: runTitle(h.reads, run),
                actions: [order(own.again, run.tasks, "side")],
              }),
              Lately(h, { props: { id } }),
              Figures(h, [
                [own.started, Moment(h, words, startOf(run))],
                [own.took, tookOf(words, run)],
                [own.how, causeText(h.reads, run.cause)],
                [own.done, format.number(run.done)],
                [own.failed, h.span.class(run.failed > 0 && "late").children(format.number(run.failed))],
              ]),
              AsyncResult.isSuccess(h.queries.failures) && failuresOf(h.queries.failures.value),
              tasksOf(report),
              objectsOf(report),
            ),
        });
      };

      return Loaded(h, words, h.queries.report, view);
    },
  })
  .pipe(Component.provide([GetDailyRun.layer, OrderDaily.layer]));
