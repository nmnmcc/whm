/** The tasks of the daily work: when each does something, how it went the last time, and switching it on and off. */
import { Array, pipe, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Within } from "#components/Views";
import { Words } from "#components/Words";
import { type DailyPlan, SwitchableTask, TaskTopic, topicOf } from "#domain/DailyRules";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { conditionText, DailyButton, DailyLate, GetDailyPlan, OrderDaily, SwitchTask, TaskSwitch } from "./Daily.ts";

type Task = DailyPlan["tasks"][number];

export const DailyTasks = Html.component({
  name: "DailyTasks",
  props: Schema.Struct({ route: StaffRoute.subset(["DailyTasks"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { plan: { query: GetDailyPlan, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { daily: own } = texts.logs;
      const { topic } = h.props.route.search;

      const lastOf = ({ last }: Task) =>
        last === null
          ? null
          : last.heldBack !== null
            ? Status(h, "warn", own.waits)
            : last.failed > 0
              ? Status(h, "bad", own.failedCount(format.count(last.failed)))
              : format.number(last.done);

      return Page(h, {
        props: { title: texts.titles.DailyTasks },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                DailyButton(h, { props: { subject: null, label: own.order, look: "side", success: own.ordered } }),
                visit.sees("Settings") &&
                  LinkButton(h, {
                    label: texts.titles.Settings,
                    icon: "settings",
                    href: StaffRoute.Settings.href({ params: { section: "automation" } }),
                  }),
              ],
            }),
            DailyLate(h, { props: {} }),
            Loaded(h, words, h.queries.plan, ({ tasks }) => {
              const of = (one: TaskTopic) => Array.filter(tasks, ({ task }) => topicOf[task] === one);
              return h.div.class("stack").children(
                Within(h, own.topic, [
                  {
                    label: words.messages.common.all,
                    count: format.number(tasks.length),
                    href: StaffRoute.DailyTasks.href(),
                    isCurrent: topic === undefined,
                  },
                  ...Array.map(TaskTopic.literals, (one) => ({
                    label: own.topics[one],
                    count: format.number(of(one).length),
                    href: StaffRoute.DailyTasks.href({ search: { topic: one } }),
                    isCurrent: topic === one,
                  })),
                ]),
                Table(h, words, {
                  rows: topic === undefined ? pipe(TaskTopic.literals, Array.flatMap(of)) : of(topic),
                  key: ({ task }) => task,
                  empty: { text: own.nothing, add: null },
                  columns: [
                    {
                      name: own.what,
                      cell: ({ task }) =>
                        h.a.attr("href", StaffRoute.DailyTask.href({ params: { task } })).children(own.tasks[task]),
                    },
                    { name: own.topic, isShort: true, cell: ({ task }) => own.topics[topicOf[task]] },
                    {
                      name: own.condition.name,
                      cell: ({ condition }) => condition && conditionText(h.reads, condition),
                    },
                    { name: own.last, isNumber: true, cell: lastOf },
                    {
                      name: own.next,
                      isNumber: true,
                      cell: ({ next }) => (next === null ? null : format.number(next)),
                    },
                    {
                      name: own.since.name,
                      isShort: true,
                      cell: ({ condition, task }) =>
                        Schema.is(SwitchableTask)(task)
                          ? TaskSwitch(h, {
                              key: task,
                              props: {
                                subject: task,
                                id: task,
                                isOn: condition !== null,
                                isOff: !visit.may("settings.change"),
                                label: own.tasks[task],
                                isBare: true,
                                told: own.switched,
                              },
                            })
                          : condition === null
                            ? texts.setup.isOff
                            : texts.setup.isOn,
                    },
                  ],
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetDailyPlan.layer, OrderDaily.layer, SwitchTask.layer]));
