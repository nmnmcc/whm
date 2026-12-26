/** The days of a month or a week, with the events of the operator, what has to be done, and what is done by itself. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton, LinkIconButton } from "#components/Button";
import { Check } from "#components/Control";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Beside, Head, Part } from "#components/Record";
import { Views } from "#components/Views";
import { type Wording, Words } from "#components/Words";
import { CalendarKind, foretold, needsOfKind } from "#domain/Calendar";
import {
  addDays,
  addMonths,
  type CalendarDate,
  dayOfMonth,
  daysUntil,
  monthOf,
  startOfMonth,
  startOfWeek,
} from "#domain/CalendarDate";
import type { CalendarEventId } from "#domain/Ids";
import type { Need } from "#domain/Permission";
import type { Reading } from "#domain/Site";

import { queries } from "../../Client.ts";
import { CalendarView, StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Block, countOn, DayPart, toldOn } from "./CalendarEntries.ts";
import { CalendarWeek } from "./CalendarWeek.ts";
import { EventForm } from "./EventForm.ts";
import { Subscription } from "./Subscription.ts";

class ListDays extends UiHttpApi.QueryService<ListDays>()("staff/ListDays", {
  ...queries,
  group: "planning",
  endpoint: "calendar",
}) {}

const Shown = StaffRoute.subset(["Calendar"]);
type Search = (typeof Shown.Type)["search"];

/** What has to be known of who looks at the calendar. */
interface Seer {
  readonly may: (needed: Need) => boolean;
  readonly reading: Reading;
}

/** What is there unless somebody asks for something else. Renewals are there every day, and seldom matter to anybody. */
const usual: ReadonlyArray<CalendarKind> = ["event", "due", "automatic"];

const kindsOf = ({ kinds = usual }: Search, seer: Seer): ReadonlyArray<CalendarKind> =>
  Array.filter(offeredTo(seer), (kind) => Array.contains(kinds, kind));

/** What somebody can choose from. */
const offeredTo = ({ may }: Seer): ReadonlyArray<CalendarKind> =>
  Array.filter(CalendarKind.literals, (kind) => {
    const needs = needsOfKind[kind];
    return needs === "any" || may(needs);
  });

/** So many of each kind a day names at most. A day of a month has room for a few, and beside it the chosen one has all. */
const named = 50;
const room = 3;

/** The first and the last day that a view has. */
const spanOf = ({ firstWeekday }: Reading, view: CalendarView, day: CalendarDate) => {
  const from = view === "week" ? startOfWeek(day, firstWeekday) : startOfMonth(day);
  return { from, to: view === "week" ? addDays(from, 6) : addDays(addMonths(from, 1, 1), -1) };
};

/** The same day some months or weeks later. */
const moved = (view: CalendarView, day: CalendarDate, by: -1 | 1): CalendarDate =>
  view === "month" ? addMonths(day, by, dayOfMonth(day)) : addDays(day, by * 7);

/** Each kind is asked for by itself, so that nobody waits for what the daily work will do to see the events. */
const daysWith = (kind: CalendarKind) => ({
  query: ListDays,
  args: ({
    props: { route },
    reads: { visit, words },
  }: {
    readonly props: { readonly route: typeof Shown.Type };
    readonly reads: { readonly visit: Seer; readonly words: Wording };
  }) => {
    const { day = words.today, view = "month" } = route.search;
    return Array.contains(kindsOf(route.search, visit), kind)
      ? { query: { ...spanOf(visit.reading, view, day), kind, each: named } }
      : undefined;
  },
});

const Message = UiSchema.TaggedEnum({ Ticked: { kind: CalendarKind, isShown: Schema.Boolean } });
const { Calendar: address } = Router.navigable(StaffRoute);

export const Calendar = Html.component({
  name: "Calendar",
  props: Schema.Struct({ route: Shown }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    event: daysWith("event"),
    due: daysWith("due"),
    automatic: daysWith("automatic"),
    renewal: daysWith("renewal"),
  },
})
  .make({
    init: () => null,
    update: {
      Ticked: ($, { isShown, kind }) => {
        const { search } = $.props.route;
        const before = kindsOf(search, $.reads.visit);
        const kinds = isShown ? [...before, kind] : Array.filter(before, (one) => one !== kind);
        return $.run(address.push({ search: { ...search, kinds } }).pipe(Command.asNoop));
      },
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { route } = h.props;
      const { format, today } = words;
      const { calendar: own } = texts.planning;
      const { edit: _, ...shown } = route.search;
      const { day = today, view = "month" } = shown;
      const { from, to } = spanOf(visit.reading, view, day);
      const linkTo = (search: Search) => StaffRoute.Calendar.href({ search: { ...shown, ...search } });
      const formOf = (id: CalendarEventId) => linkTo({ edit: id });
      const reads = { texts, visit, words };
      const { firstWeekday } = visit.reading;

      const kinds = kindsOf(route.search, visit);
      const { automatic, due, event, renewal } = h.queries;
      const results = Array.map(kinds, (kind) => ({ kind, result: { automatic, due, event, renewal }[kind] }));
      const all = Array.flatMap(results, ({ result }) => Option.getOrElse(AsyncResult.value(result), () => []));

      const cell = (on: CalendarDate) => {
        const told = toldOn(reads, all, on, formOf);
        const rest = countOn(all, on) - Math.min(told.length, room);
        return h.td
          .key(on)
          .attr("data-chosen", on === day && on !== today ? "" : undefined)
          .children(
            h.a
              .class("calendar-day")
              .attrs({
                href: linkTo({ day: on }),
                "aria-label": format.dayAndWeekday(on),
                "aria-current": on === today ? "date" : undefined,
              })
              .children(`${dayOfMonth(on)}`),
            ...Array.map(Array.take(told, room), (one) =>
              Block(h, reads, one, { hasTime: one.kind === "event" }).key(`${one.kind} ${one.key}`),
            ),
            h.span
              .class("calendar-marks")
              .attr("aria-hidden", "true")
              .children(
                ...Array.map(Array.take(told, room), (one) =>
                  h.span.key(`${one.kind} ${one.key}`).class("calendar-mark").attr("data-kind", one.kind),
                ),
              ),
            rest > 0 &&
              h.a
                .class("calendar-more")
                .attr("href", linkTo({ day: on }))
                .children(own.more(format.count(rest))),
          );
      };

      const first = startOfWeek(from, firstWeekday);
      const weeks = Math.ceil((daysUntil(first, to) + 1) / 7);
      const month = () =>
        h.table.class("calendar-month").children(
          h.thead(
            h.tr(
              ...Array.makeBy(7, (index) => {
                const on = addDays(first, index);
                return h.th.key(on).attr("scope", "col").children(format.weekday(on, "short"));
              }),
            ),
          ),
          h.tbody(
            ...Array.makeBy(weeks, (week) =>
              h.tr.key(`${week}`).children(
                ...Array.makeBy(7, (index) => {
                  const on = addDays(first, 7 * week + index);
                  return monthOf(on) === monthOf(day) ? cell(on) : h.td.key(on).class("calendar-beyond");
                }),
              ),
            ),
          ),
        );

      const choice = Part(
        h,
        { title: own.kind },
        h.ul.class("stack stack-s").children(
          ...Array.map(offeredTo(visit), (kind) => {
            const isShown = Array.contains(kinds, kind);
            return h.li
              .key(kind)
              .class("row-apart")
              .children(
                Check(h, {
                  label: own.kinds[kind],
                  about: kind === "automatic" ? own.foretold(format.count(foretold)) : undefined,
                  isChecked: isShown,
                  // Something is always shown.
                  isOff: isShown && kinds.length === 1,
                  onToggle: (next) => Message.Ticked({ kind, isShown: next }),
                }),
                h.span.class("calendar-mark").attrs({ "data-kind": kind, "aria-hidden": "true" }),
              );
          }),
        ),
      );

      const title = view === "week" ? format.span({ from, until: to }) : format.month(day);
      return Page(h, {
        props: { title, headTitle: texts.titles.Calendar },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1.attr("aria-live", "polite")),
              actions: [
                h.nav
                  .class("row calendar-steps")
                  .attr("aria-label", title)
                  .children(
                    LinkIconButton(h, { icon: "left", label: own.before, href: linkTo({ day: moved(view, day, -1) }) }),
                    LinkButton(h, {
                      label: own.today,
                      href: StaffRoute.Calendar.href({ search: Struct.omit(shown, ["day"]) }),
                    }),
                    LinkIconButton(h, { icon: "right", label: own.after, href: linkTo({ day: moved(view, day, 1) }) }),
                  ),
                Opening(h, {
                  props: { label: texts.titles.NewEvent, href: linkTo({ edit: "new" }), look: "side", icon: "add" },
                }),
              ],
            }),
            Views(
              h,
              own.shows,
              Array.map(CalendarView.literals, (each) => ({
                href: linkTo({ view: each }),
                label: own.views[each],
                isCurrent: each === view,
              })),
            ),
            EventForm(h, { props: { route } }),
            ...Array.map(
              results,
              ({ kind, result }) =>
                AsyncResult.isFailure(result) && h.div.key(kind).children(Loaded(h, words, result, () => h.div())),
            ),
            view === "week"
              ? CalendarWeek(h, { props: { route, from, kinds, all } })
              : Beside(
                  h,
                  [DayPart(h, reads, all, day, formOf), choice, Subscription(h, { props: {} })],
                  h.div.class("calendar").children(month()),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListDays.layer]));
