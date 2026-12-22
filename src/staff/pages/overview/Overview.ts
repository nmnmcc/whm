/** The first page of the staff: parts that each of them puts in order, folds and hides as they like. */
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { type Arrangement, Part, type PartLook } from "#domain/Arrangement";
import { isRequired } from "#domain/Health";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCounts } from "../../Waiting.ts";
import { ArrangeForm, arranging, partNames } from "./Arranging.ts";
import { Arrange, GetArrangement, GetFirstSteps } from "./Counts.ts";
import { Activity, Automation, OwnTodos, ServerUse, Wellbeing } from "./Latest.ts";
import { NewRelease } from "./NewRelease.ts";
import { Held, Income, Running, Waiting } from "./Numbers.ts";
import { CustomersOnline, StaffOnline } from "./Online.ts";
import { Trend } from "./Trend.ts";

const Message = UiSchema.TaggedEnum({
  Toggled: { part: Part, isOpen: Schema.Boolean },
  /** Or not, which shows when they come back, and is no harm. */
  Kept: {},
  Arranged: {},
});

const turned = (parts: Arrangement, part: Part, look: PartLook): Arrangement =>
  Array.map(parts, (one) => (one.part === part ? { part, look } : one));

export const Overview = Html.component({
  name: "Overview",
  props: Schema.Struct({ route: StaffRoute.subset(["Overview"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    arrangement: { query: GetArrangement, args: () => ({}) },
    counts: { query: GetCounts, args: () => ({}) },
    steps: { query: GetFirstSteps, args: ({ reads: { visit } }) => (visit.sees("FirstSteps") ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: {
      Toggled: ($, { isOpen, part }) =>
        Option.match(AsyncResult.value($.queries.arrangement), {
          onNone: () => $.model,
          onSome: ({ parts }) => {
            const look = isOpen ? "open" : "folded";
            // A browser also tells of those that are open from the beginning.
            return Array.some(parts, (one) => one.part === part && one.look === look)
              ? $.model
              : $.run(
                  Arrange.make({ payload: { parts: turned(parts, part, look) } }).pipe(
                    Command.match({ onSuccess: () => Message.Kept(), onFailure: () => Message.Kept() }),
                  ),
                );
          },
        }),
      Kept: ($) => $.model,
      Arranged: ($) => $.run(Router.push(StaffRoute, StaffRoute.Overview()).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { overview: own } = texts;
      const { arrange, step = "day" } = h.props.route.search;
      const names = partNames(texts);

      const left = pipe(
        AsyncResult.value(h.queries.steps),
        Option.map(Array.countBy((one) => !one.isDone && isRequired(one.step))),
        Option.getOrElse(() => 0),
      );
      const isLate = Option.exists(AsyncResult.value(h.queries.counts), ({ daily }) => daily.isLate);

      const contentOf = {
        waiting: () => Waiting(h, {}),
        todos: () => OwnTodos(h, {}),
        trend: () => Trend(h, { props: { step } }),
        income: () => Income(h, {}),
        balances: () => Held(h, {}),
        running: () => Running(h, {}),
        automation: () => Automation(h, {}),
        health: () => Wellbeing(h, {}),
        activity: () => Activity(h, {}),
        customersOnline: () => CustomersOnline(h, {}),
        staffOnline: () => StaffOnline(h, {}),
        servers: () => ServerUse(h, {}),
      };

      return Page(h, {
        props: { title: texts.titles.Overview },
        view: (page) =>
          h.section.class("stack-l stack").children(
            h.div
              .class("row-apart")
              .children(
                page.title(h.h1),
                arrange === undefined &&
                  h.a.attr("href", StaffRoute.Overview.href({ search: { arrange: "yes" } })).children(own.arrange),
              ),
            NewRelease(h, { props: {} }),
            left > 0 &&
              h.p
                .class("notice")
                .children(
                  texts.health.first.left(words.format.count(left)),
                  " ",
                  h.a.attr("href", StaffRoute.FirstSteps.href()).children(texts.health.first.go),
                ),
            isLate &&
              h.p
                .class("notice notice-bad")
                .children(
                  texts.logs.daily.late,
                  " ",
                  visit.sees("DailyWork") &&
                    h.a.attr("href", StaffRoute.DailyWork.href()).children(texts.logs.daily.see),
                ),
            Loaded(h, words, h.queries.arrangement, (arrangement) =>
              arrange === undefined
                ? h.div.class("stack").children(
                    ...Array.flatMap(arrangement.parts, ({ look, part }) =>
                      look === "hidden"
                        ? []
                        : [
                            Unfold(
                              h,
                              h.h2(names[part]),
                              look === "open" && h.div.class("stack").children(contentOf[part]()),
                            )
                              .key(part)
                              .open(look === "open")
                              .on("toggle", ({ open }) => Message.Toggled({ part, isOpen: open })),
                          ],
                    ),
                  )
                : ArrangeForm(h, {
                    props: { initial: arrangement, subject: null },
                    onEmit: { Sent: () => Message.Arranged() },
                    view: (form) => arranging(h, h.reads, form),
                  }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetArrangement.layer, Arrange.layer, GetCounts.layer, GetFirstSteps.layer]));
