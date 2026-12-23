/** The first page of the staff: cards that each of them puts in order, folds and hides where they are. */
import { IconButton } from "@nmnmcc/material/IconButton";
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { explain, Failure } from "#components/Failure";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { told } from "#components/Submission";
import { Words } from "#components/Words";
import { type Arrangement, looking, Part } from "#domain/Arrangement";
import { stepsLeft } from "#domain/Health";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCounts } from "../../Waiting.ts";
import { hiddenIn, PageMenu, partNames, PartMenu } from "./Arranging.ts";
import { Arrange, GetArrangement, GetFirstSteps } from "./Counts.ts";
import { ForYou } from "./ForYou.ts";
import { Activity, Automation, BoardNotes, ServerUse, Wellbeing } from "./Latest.ts";
import { NewRelease } from "./NewRelease.ts";
import { Held, Income, Running, Waiting } from "./Numbers.ts";
import { CustomersOnline, StaffOnline } from "./Online.ts";
import { Trend } from "./Trend.ts";

const Message = UiSchema.TaggedEnum({
  Unfolded: { part: Part },
  /** Its card goes, and with it what has the focus. That goes to the one that takes its place. */
  Hidden: { next: Part },
  Focused: {},
  /** The page shows it by itself. */
  Arranged: {},
  Failed: { failure: Failure },
});

const Name = Html.ref("PartName", "h2");
const focusOn = (part: Part) => HtmlCommand.focus(Name.at(part), () => Message.Focused());

/** What needs more room than one column has. */
const widths: Partial<Record<Part, string>> = { waiting: "overview-all", trend: "overview-wide" };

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
      Unfolded: ($, { part }) =>
        Option.match(AsyncResult.value($.queries.arrangement), {
          onNone: () => $.model,
          onSome: ({ parts }) =>
            $.run(
              Arrange.make({ payload: { parts: looking(parts, part, "open") } }).pipe(
                Command.match({
                  onSuccess: () => Message.Arranged(),
                  onFailure: (failure) => Message.Failed({ failure }),
                }),
              ),
              // The button that was pressed goes.
              focusOn(part),
            ),
        }),
      Hidden: ($, { next }) => $.set($.model).run(focusOn(next)),
      Focused: ($) => $.model,
      Arranged: ($) => $.model,
      Failed: ($, { failure }) => $.set($.model).send(ToastProvider, told(explain(failure, $.reads.words))),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, overview: own } = texts;
      const { format } = words;
      const { step = "day" } = h.props.route.search;
      const names = partNames(texts);

      const left = pipe(
        AsyncResult.value(h.queries.steps),
        Option.map((steps) => stepsLeft(steps).length),
        Option.getOrElse(() => 0),
      );
      const isLate = Option.exists(AsyncResult.value(h.queries.counts), ({ daily }) => daily.isLate);

      const contentOf = {
        waiting: () => Waiting(h, {}),
        you: () => ForYou(h, {}),
        trend: () => Trend(h, { props: { step } }),
        income: () => Income(h, {}),
        board: () => BoardNotes(h, {}),
        automation: () => Automation(h, {}),
        health: () => Wellbeing(h, {}),
        activity: () => Activity(h, {}),
        running: () => Running(h, {}),
        balances: () => Held(h, {}),
        customersOnline: () => CustomersOnline(h, {}),
        staffOnline: () => StaffOnline(h, {}),
        servers: () => ServerUse(h, {}),
      };

      const card =
        (all: Arrangement, shown: Arrangement) =>
        ({ look, part }: Arrangement[number], place: number) => {
          const name = names[part];
          const heading = `part-${part}`;
          const next = shown[place + 1] ?? shown[place - 1];
          const placed = (to: number) => catalog.order.place(name, format.count(to), format.count(shown.length));
          return h.section
            .key(part)
            .class("card overview-part", widths[part], look === "folded" && "overview-folded")
            .attr("aria-labelledby", heading)
            .children(
              h.header.class("overview-head").children(
                h.h2.ref(Name.at(part)).id(heading).attr("tabindex", "-1").children(name),
                look === "folded" &&
                  IconButton(h, {
                    icon: "expand_more",
                    ariaLabel: own.unfoldPart(name),
                    onPress: Message.Unfolded({ part }),
                  }),
                PartMenu(h, {
                  key: part,
                  props: {
                    subject: { all, part },
                    label: own.arrangePart(name),
                    entries: [
                      look === "folded"
                        ? { name: "unfold", label: own.unfold, icon: "unfold_more" }
                        : { name: "fold", label: own.fold, icon: "unfold_less" },
                      ...(place === 0
                        ? []
                        : [{ name: "earlier", label: own.earlier, icon: "arrow_upward", success: placed(place) }]),
                      ...(place === shown.length - 1
                        ? []
                        : [{ name: "later", label: own.later, icon: "arrow_downward", success: placed(place + 2) }]),
                      { name: "hide", label: own.hide, icon: "visibility_off", success: own.hidden(name) },
                    ],
                  },
                  onEmit: {
                    Done: ({ name: done }) =>
                      done === "hide" && next !== undefined ? Message.Hidden({ next: next.part }) : undefined,
                  },
                }),
              ),
              look === "open" && contentOf[part](),
            );
        };

      return Page(h, {
        props: { title: texts.titles.Overview },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: Array.map(Option.toArray(AsyncResult.value(h.queries.arrangement)), ({ isOwn, parts }) =>
                PageMenu(h, {
                  props: {
                    subject: parts,
                    label: own.arrange,
                    entries: [
                      ...Array.map(hiddenIn(parts), (part) => ({
                        name: part,
                        label: own.show(names[part]),
                        icon: "visibility",
                      })),
                      { name: "asRole", label: own.asRole, icon: isOwn ? "undo" : "check", success: own.isAsRole },
                    ],
                  },
                }),
              ),
            }),
            NewRelease(h, { props: {} }),
            left > 0 &&
              h.p
                .class("notice")
                .children(
                  texts.health.first.left(format.count(left)),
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
            Loaded(h, words, h.queries.arrangement, ({ parts }) => {
              const shown = Array.filter(parts, ({ look }) => look !== "hidden");
              return Array.isReadonlyArrayEmpty(shown)
                ? h.p.class("empty").children(own.allHidden)
                : h.div.class("overview").children(...Array.map(shown, card(parts, shown)));
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetArrangement.layer, Arrange.layer, GetCounts.layer, GetFirstSteps.layer]));
