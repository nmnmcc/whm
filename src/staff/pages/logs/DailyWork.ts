/** The times that the daily work was done, all of it or some tasks. */
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { List } from "#components/List";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Several } from "#components/Several";
import { Pager, Status } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { DailyRunId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import {
  causeText,
  DailyButton,
  DailyLate,
  isGoingOn,
  Lately,
  often,
  OrderDaily,
  runTitle,
  startOf,
  tookOf,
} from "./Daily.ts";

class ListDailyRuns extends UiHttpApi.QueryService<ListDailyRuns>()("staff/ListDailyRuns", {
  ...queries,
  group: "logs",
  endpoint: "dailyRuns",
  refetchInterval: (result) =>
    AsyncResult.isSuccess(result) && Array.some(result.value.entries, isGoingOn) ? often : undefined,
}) {}

const { DailyRun: page } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Ordered: { id: DailyRunId } });

export const DailyWork = Html.component({
  name: "DailyWork",
  props: Schema.Struct({ route: StaffRoute.subset(["DailyWork"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { runs: { query: ListDailyRuns, args: ({ props: { route } }) => ({ query: route.search }) } },
})
  .make({
    init: () => null,
    update: { Ordered: ($, { id }) => $.run(page.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { daily: own } = texts.logs;
      const { before } = h.props.route.search;

      return Page(h, {
        props: { title: texts.titles.DailyWork },
        view: (around) =>
          h.section.class("stack").children(
            Head(h, {
              title: around.title(h.h1),
              actions: [
                DailyButton(h, {
                  props: { subject: null, label: own.order, look: "side", success: own.ordered },
                  onEmit: { Done: ({ result }) => Message.Ordered({ id: result }) },
                }),
              ],
            }),
            DailyLate(h, { props: {} }),
            Lately(h, { props: { id: null } }),
            Loaded(h, words, h.queries.runs, (runs) =>
              h.div.class("stack").children(
                Several(
                  h,
                  words,
                  { rows: runs.entries, name: (run) => format.instant(startOf(run)), actions: false },
                  List(h, words, {
                    label: texts.titles.DailyWork,
                    rows: runs.entries,
                    name: (run) => format.instant(startOf(run)),
                    href: ({ id }) => StaffRoute.DailyRun.href({ params: { id } }),
                    empty: own.none,
                    first: { name: own.started },
                    columns: [
                      { name: own.how, cell: (_, { cause }) => causeText(h.reads, cause) },
                      { name: own.what, cell: (_, run) => runTitle(h.reads, run) },
                      { name: own.done, isNumber: true, cell: (_, { done }) => format.number(done) },
                      {
                        name: own.failed,
                        isNumber: true,
                        cell: (row, { failed }) =>
                          failed > 0 ? Status(row, "bad", format.number(failed)) : format.number(failed),
                      },
                      {
                        name: own.took,
                        isNumber: true,
                        cell: (row, run) =>
                          run.progress === "over"
                            ? tookOf(words, run)
                            : Status(row, run.progress === "broken_off" ? "bad" : "info", own.progress[run.progress]),
                      },
                    ],
                  }),
                ),
                Pager(h, words, before, nextOf(runs), (more) => StaffRoute.DailyWork.href({ search: more })),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListDailyRuns.layer, OrderDaily.layer]));
