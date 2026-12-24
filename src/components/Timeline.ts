/** When what happens with a thing: what was, how it is today, and what is ahead. */
import { Array, Order, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { type CalendarDate, isAfter } from "#domain/CalendarDate";

import type { Wording } from "./Words.ts";

/** Something at its time, and whether that was before, is how it stands now, or is still ahead. */
export interface Step {
  readonly when: "next" | "now" | "past";
  readonly name: string;
  /** The time for programs, and as the reader writes it. */
  readonly at: string;
  readonly time: string;
}

/** What follows each other, in the order in which it is given. */
export const Course = <M>(h: Html.H<M>, steps: ReadonlyArray<Step>) =>
  h.ol.class("timeline").children(
    ...Array.map(steps, ({ at, name, time, when }) =>
      h.li
        .key(`${when} ${at} ${name}`)
        .class(`timeline-${when}`)
        .attr("aria-current", when === "now" ? "date" : undefined)
        .children(h.time.class("timeline-day").attr("datetime", at).children(time), h.span(name)),
    ),
  );

/** What happens on a day, or not at all as long as there is none. */
export type Event = readonly [name: string, day: CalendarDate | null];

export const Timeline = <M>(
  h: Html.H<M>,
  { format, today }: Pick<Wording, "format" | "today">,
  /** The state of today, or none if nothing happens with it any more. */
  now: string | null,
  events: ReadonlyArray<Event>,
) => {
  const dated = Array.sort(
    Array.flatMap(events, ([name, day]) => (day === null ? [] : [{ name, day, isAhead: isAfter(day, today) }])),
    Order.mapInput(Order.String, ({ day }: { readonly day: CalendarDate }) => day),
  );
  const step = (when: Step["when"], { day, name }: { readonly name: string; readonly day: CalendarDate }): Step => ({
    when,
    name,
    at: day,
    time: format.day(day),
  });
  return Course(h, [
    ...Array.map(
      Array.filter(dated, ({ isAhead }) => !isAhead),
      (event) => step("past", event),
    ),
    ...(now === null ? [] : [step("now", { name: now, day: today })]),
    ...Array.map(Array.filter(dated, Struct.get("isAhead")), (event) => step("next", event)),
  ]);
};
