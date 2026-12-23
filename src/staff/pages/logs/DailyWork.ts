/** What the daily work did each time, all of it or some tasks, and having it done at once. */
import { Array, Predicate, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Badge, Empty, Facts, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { type DailyRun, inOrder } from "#domain/DailyWork";
import { DailyRunId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { opening, Panes } from "../../Panes.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { causeText, DailyButton, DailyTop, OrderDaily, runTitle, SubjectLink, subjectStatus } from "./Daily.ts";
import { Days, EntryLine } from "./Log.ts";
import { TroubleText } from "./TroubleText.ts";

/** Whoever has ordered something sees how it goes. */
const often = "3 seconds";
const isGoingOn = ({ progress }: DailyRun): boolean => progress === "waiting" || progress === "under_way";

class ListDailyRuns extends UiHttpApi.QueryService<ListDailyRuns>()("staff/ListDailyRuns", {
  ...queries,
  group: "logs",
  endpoint: "dailyRuns",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && Array.some(result.value.entries, isGoingOn) ? often : undefined,
}) {}
class GetDailyRun extends UiHttpApi.QueryService<GetDailyRun>()("staff/GetDailyRun", {
  ...queries,
  group: "logs",
  endpoint: "dailyRun",
  refetchInterval: (result) => (AsyncResult.isSuccess(result) && isGoingOn(result.value.run) ? often : undefined),
}) {}

const { DailyWork: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Ordered: { id: DailyRunId } });

export const DailyWork = Html.component({
  name: "DailyWork",
  props: Schema.Struct({ route: StaffRoute.subset(["DailyWork"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    runs: {
      query: ListDailyRuns,
      args: ({ props: { route } }) =>
        route.search.before === undefined ? { query: {} } : { query: { before: route.search.before } },
    },
    run: {
      query: GetDailyRun,
      args: ({ props: { route } }) => {
        const { earlier, only, open, task } = route.search;
        return open === undefined
          ? undefined
          : {
              params: { id: open },
              query: {
                ...(task === undefined ? {} : { task }),
                ...(only === undefined ? {} : { only }),
                ...(earlier === undefined ? {} : { before: earlier }),
              },
            };
      },
    },
  },
})
  .make({
    init: () => null,
    update: {
      Opened: ($, { id }) => $.run(opening(id)),
      Ordered: ($, { id }) => $.run(address.push({ search: { open: id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { vocabulary } = messages;
      const { calls, daily: own } = texts.logs;
      const { search } = h.props.route;
      const { before, open } = search;
      const listed = before === undefined ? {} : { before };
      const order = (label: string, tasks: DailyRun["tasks"], look: "plain" | "usual") =>
        DailyButton(h, {
          props: { subject: tasks, label, look, success: own.ordered },
          onEmit: { Done: ({ result }) => Message.Ordered({ id: result }) },
        });

      /** What was done the time that is open, and for whom. */
      const entry = (id: DailyRunId) =>
        Loaded(h, words, h.queries.run, ({ counts, entries, run }) => {
          // What is done for many at once is only counted, so nothing may be left to tell.
          const isTold =
            entries.entries.length > 0 ||
            Array.some([search.task, search.only, search.earlier], Predicate.isNotUndefined);
          return h.article.class("stack").children(
            h.h2(runTitle(h.reads, run)),
            Facts(h, [
              [own.day, format.day(run.day)],
              [own.how, causeText(h.reads, run.cause)],
              [
                own.ended,
                run.progress === "over" && run.endedAt !== null
                  ? Moment(h, words, run.endedAt)
                  : run.progress !== "over" && own.progress[run.progress],
              ],
            ]),
            run.progress === "broken_off" && h.p(own.broken),
            Table(h, words, {
              // Of all of the work, what there was nothing to do for is only in the way of the rest.
              rows: run.tasks === null ? Array.filter(counts, ({ done, failed }) => done + failed > 0) : counts,
              key: ({ task }) => task,
              empty: { text: run.progress === "over" ? own.nothing : own.nothingYet, add: null },
              columns: [
                {
                  name: own.what,
                  cell: ({ failed, task }) =>
                    h.div(
                      h.a
                        .attr("href", StaffRoute.DailyWork.href({ search: { ...listed, open: id, task } }))
                        .children(vocabulary.dailyTask[task]),
                      failed > 0 && order(own.orderOne, [task], "plain"),
                    ),
                },
                { name: own.done, cell: ({ done }) => format.number(done), isNumber: true, needsName: true },
                {
                  name: own.failed,
                  cell: ({ failed }) => (failed > 0 ? Badge(h, "bad", format.number(failed)) : format.number(failed)),
                  isNumber: true,
                  needsName: true,
                },
                { name: own.took, cell: ({ took }) => format.duration(took), isNumber: true, needsName: true },
              ],
            }),
            isTold &&
              Filter(
                h,
                FilterChoice({
                  label: own.what,
                  name: "task",
                  value: search.task,
                  options: Array.map(inOrder(run.tasks), (value) => ({
                    value,
                    label: vocabulary.dailyTask[value],
                  })),
                }),
                FilterChoice({
                  label: calls.result,
                  name: "only",
                  value: search.only,
                  options: [{ value: "failed", label: own.onlyFailed }],
                }),
              ),
            isTold &&
              Table(h, words, {
                rows: entries.entries,
                key: (one) => one.id,
                empty: { text: messages.common.nothing, add: null },
                columns: [
                  { name: own.what, cell: ({ task }) => vocabulary.dailyTask[task] },
                  { name: own.subject, cell: ({ subject }) => subject && SubjectLink(h, words, visit, subject) },
                  { name: own.now, cell: ({ subject }) => subject && subjectStatus(words, subject) },
                  { name: own.trouble, cell: ({ trouble }) => trouble && TroubleText(h, { texts, words }, trouble) },
                ],
              }),
            Pager(h, words, search.earlier, nextOf(entries), (more) =>
              StaffRoute.DailyWork.href({
                search: {
                  ...Struct.omit(search, ["earlier"]),
                  ...(more.before === undefined ? {} : { earlier: more.before }),
                },
              }),
            ),
          );
        });

      return Page(h, {
        props: { title: texts.titles.DailyWork },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: own.about, actions: [order(own.order, null, "usual")] }),
            DailyTop(h, { props: { current: "DailyWork" } }),
            Panes(h, {
              list: (isWide) =>
                Loaded(h, words, h.queries.runs, (runs) => {
                  const lines = Array.map(runs.entries, (run) => ({ ...run, createdAt: run.orderedAt }));
                  return h.div.class("stack").children(
                    Array.isReadonlyArrayNonEmpty(lines)
                      ? Days(h, h.reads, lines, (run) => {
                          const { cause, createdAt, done, failed, id, progress, tasks } = run;
                          const isBad = failed > 0;
                          return EntryLine(h, words, {
                            id,
                            title: runTitle(h.reads, run),
                            about: [
                              ...(tasks === null
                                ? []
                                : tasks.length === 1
                                  ? [own.some(format.count(1))]
                                  : Array.map(tasks, (task) => vocabulary.dailyTask[task])),
                              causeText(h.reads, cause),
                              progress === "over" ? own.doneCount(format.count(done)) : own.progress[progress],
                              isBad ? own.failedCount(format.count(failed)) : "",
                            ],
                            createdAt,
                            icon: isBad ? "error" : progress === "over" ? "task_alt" : "pending",
                            isBad,
                            href: StaffRoute.DailyWork.href({ search: { ...listed, open: id } }),
                            isOpen: id === open,
                            isWide,
                          });
                        })
                      : Empty(h, { icon: "event_repeat", text: own.none }),
                    Pager(h, words, before, nextOf(runs), (more) => StaffRoute.DailyWork.href({ search: more })),
                  );
                }),
              entry: open === undefined ? null : entry(open),
              back: { label: texts.logs.toList, href: StaffRoute.DailyWork.href({ search: listed }) },
              none: own.choose,
              icon: "event_repeat",
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListDailyRuns.layer, GetDailyRun.layer, OrderDaily.layer, PatchAddress.layer]));
