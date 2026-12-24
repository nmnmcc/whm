/** When somebody is there to answer, if the operator tells. */
import { Array, Equal, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Facts } from "#components/Show";
import { type Wording, Words } from "#components/Words";
import { addDays, CalendarDate } from "#domain/CalendarDate";
import type { Shift, WorkWeek } from "#domain/WorkTime";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class ReadHours extends UiHttpApi.QueryService<ReadHours>()("customer/ReadHours", {
  ...queries,
  group: "guestTickets",
  endpoint: "hours",
}) {}

const days = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const satisfies ReadonlyArray<keyof WorkWeek>;

/** A day that has the name of the one with this place in the list. */
const named = (index: number) => addDays(CalendarDate.make("2001-01-01"), index);

/** The days of a week on which somebody works, with those that follow each other and are alike in one. */
export const spansOf = (week: WorkWeek) =>
  Array.flatMap(
    Array.groupWith(
      Array.map(days, (day, index) => ({ on: named(index), shift: week[day] })),
      (one, other) => Equal.equals(one.shift, other.shift),
    ),
    (alike) => {
      const { on: from, shift } = Array.headNonEmpty(alike);
      return shift === null ? [] : [{ span: { from, until: Array.lastNonEmpty(alike).on }, shift }];
    },
  );

export const Hours = Html.component({
  name: "Hours",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { hours: { query: ReadHours, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const own = texts.content.help.hours;
      const hours = Option.getOrNull(Option.flatMapNullishOr(AsyncResult.value(h.queries.hours), (found) => found));
      if (hours === null) return h.span.attr("hidden", "");
      const { restDays, timeZone, week } = hours;
      return Part(
        h,
        { title: own.title },
        Facts(h, [
          ...Array.map(
            spansOf(week),
            ({ shift, span }) => [format.weekdays(span), written(words, own, shift)] as const,
          ),
          ...Array.map(
            restDays,
            ({ day, name, shift }) =>
              [
                format.day(day),
                h.span.children(
                  shift === null ? own.closed : written(words, own, shift),
                  " ",
                  h.span.class("faint").children(words.translate(name)),
                ),
              ] as const,
          ),
          [own.timeZone, timeZone] as const,
        ]),
      );
    },
  })
  .pipe(Component.provide(ReadHours.layer));

const written = ({ format }: Wording, { always }: { readonly always: string }, { from, until }: Shift): string =>
  from === until ? always : `${format.clock(from)} – ${format.clock(until)}`;
