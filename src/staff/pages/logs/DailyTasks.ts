/** The tasks of the daily work: how each went the last time, what it would do now, and having it done alone. */
import { List, ListIcon, ListItemLink } from "@nmnmcc/material/List";
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Badge, Facts, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { DailyPlan, DailyTask } from "#domain/DailyWork";
import { DailyRunId } from "#domain/Ids";

import { outside } from "../../Client.ts";
import { opening, opensBeside, Panes } from "../../Panes.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { DailyButton, DailyTop, GetDailyPlan, OrderDaily, SubjectLink, subjectStatus } from "./Daily.ts";

class GetDailyDue extends UiHttpApi.QueryService<GetDailyDue>()("staff/GetDailyDue", {
  ...outside,
  group: "logs",
  endpoint: "dailyDue",
}) {}

const { DailyWork: history } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Ordered: { id: DailyRunId } });

export const DailyTasks = Html.component({
  name: "DailyTasks",
  props: Schema.Struct({ route: StaffRoute.subset(["DailyTasks"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    plan: { query: GetDailyPlan, args: () => ({}) },
    due: {
      query: GetDailyDue,
      args: ({
        props: {
          route: {
            search: { open },
          },
        },
      }) => (open === undefined ? undefined : { params: { task: open } }),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Opened: ($, { id }) => $.run(opening(id)),
      Ordered: ($, { id }) => $.run(history.push({ search: { open: id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { daily: own } = texts.logs;
      const { open } = h.props.route.search;

      const factsOf = (task: DailyTask, last: DailyPlan["tasks"][number]["last"]) =>
        last === null
          ? h.p(own.never)
          : Facts(h, [
              [
                own.last,
                h.a
                  .attr("href", StaffRoute.DailyWork.href({ search: { open: last.runId, task } }))
                  .children(Moment(h, words, last.endedAt)),
              ],
              [own.done, format.number(last.done)],
              [own.failed, last.failed > 0 ? Badge(h, "bad", format.number(last.failed)) : format.number(last.failed)],
              [own.took, format.duration(last.took)],
            ]);

      const entry = (task: DailyTask, { tasks }: DailyPlan) =>
        h.article.class("stack").children(
          h.h2(own.tasks[task]),
          ...Array.map(
            Array.filter(tasks, (one) => one.task === task),
            ({ last }) => factsOf(task, last),
          ),
          h.h3(own.due),
          Loaded(h, words, h.queries.due, ({ count, subjects }) => {
            const rows = Array.map(subjects, (subject, place) => ({ subject, place }));
            return h.div.class("stack").children(
              h.p(count === 0 ? own.dueNothing : own.dueCount(format.count(count))),
              subjects.length > 0 && subjects.length < count && h.p(own.dueFirst(format.count(subjects.length))),
              subjects.length > 0 &&
                Table(h, words, {
                  rows,
                  key: ({ place }) => String(place),
                  empty: { text: own.dueNothing, add: null },
                  columns: [
                    { name: own.subject, cell: ({ subject }) => SubjectLink(h, words, visit, subject) },
                    { name: own.now, cell: ({ subject }) => subjectStatus(words, subject) },
                  ],
                }),
            );
          }),
          DailyButton(h, {
            props: { subject: [task], label: own.orderOne, look: "primary", success: own.ordered },
            onEmit: { Done: ({ result }) => Message.Ordered({ id: result }) },
          }),
        );

      return Page(h, {
        props: { title: texts.titles.DailyTasks },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: own.about }),
            DailyTop(h, { props: { current: "DailyTasks" } }),
            Loaded(h, words, h.queries.plan, (plan) =>
              Panes(h, {
                list: (isWide) =>
                  List(h, { label: own.parts, variant: "segmented" }).children(
                    ...Array.map(plan.tasks, ({ last, task }) => {
                      const isBad = last !== null && last.failed > 0;
                      return ListItemLink(h, {
                        headline: own.tasks[task],
                        supportingText:
                          last === null
                            ? own.never
                            : Array.join(
                                [
                                  format.instant(last.endedAt),
                                  own.doneCount(format.count(last.done)),
                                  ...(isBad ? [own.failedCount(format.count(last.failed))] : []),
                                ],
                                " · ",
                              ),
                        leading: [ListIcon(h, isBad ? "error" : last === null ? "pending" : "task_alt")],
                        href: StaffRoute.DailyTasks.href({ search: { open: task } }),
                        current: task === open,
                        element: isWide ? opensBeside(h.a, () => Message.Opened({ id: task })) : h.a,
                      })
                        .class(isBad && "log-bad")
                        .key(task);
                    }),
                  ),
                entry: open === undefined ? null : entry(open, plan),
                back: { label: own.allTasks, href: StaffRoute.DailyTasks.href() },
                none: own.chooseTask,
                icon: "checklist",
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetDailyPlan.layer, GetDailyDue.layer, OrderDaily.layer, PatchAddress.layer]));
