/** What happens on the days around one of them, in lanes below each other: by the rules that hold, and by those that are to. */
import { Array, Order, pipe, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";

/** Something on one of the days. */
export interface DayEvent<Lane extends string> {
  readonly lane: Lane;
  /** How many days after the one that all of them are counted from. */
  readonly day: number;
  /** Tells it from others on the same day. */
  readonly key: string;
  readonly name: string;
  /** What only it is about, if not everything is. */
  readonly about?: string | undefined;
}

/** Between two days far from each other is no more room than for so many. */
const longest = 14;

export const DayLine = <M, Lane extends string>(
  h: Html.H<M>,
  { format }: Pick<Wording, "format">,
  {
    label,
    lanes,
    next,
    now,
    zero,
  }: {
    readonly label: string;
    /** From top to bottom, with their names. */
    readonly lanes: ReadonlyArray<readonly [lane: Lane, name: string]>;
    /** What the day is called from which the others are counted. */
    readonly zero: string;
    /** By the rules that hold, and by those that are to hold. What only one of them does looks different. */
    readonly now: ReadonlyArray<DayEvent<Lane>>;
    readonly next: ReadonlyArray<DayEvent<Lane>>;
  },
) => {
  const keyOf = ({ day, key }: DayEvent<Lane>) => `${key} ${day}`;
  const [known, wanted] = [Array.map(now, keyOf), Array.map(next, keyOf)];
  const events = [
    ...Array.map(next, (event) => ({ ...event, look: Array.contains(known, keyOf(event)) ? "" : "flow-new" })),
    ...Array.map(
      Array.filter(now, (event) => !Array.contains(wanted, keyOf(event))),
      (event) => ({ ...event, look: "flow-gone" }),
    ),
  ];
  const days = Array.sort(Array.dedupe([0, ...Array.map(events, Struct.get("day"))]), Order.Number);
  const columns = Array.map(days, (day, index) => {
    const following = days[index + 1];
    return following === undefined ? "min-content" : `minmax(min-content, ${Math.min(following - day, longest)}fr)`;
  });
  return (
    h.div
      .class("card flow")
      // Where there is no room for all of the days, the keys move them.
      .attrs({ tabindex: "0", role: "group", "aria-label": label })
      .style({ "--days": Array.join(columns, " ") })
      .children(
        h.div
          .class("flow-lanes")
          .attr("aria-hidden", "true")
          .children(h.span(), ...Array.map(lanes, ([, name]) => h.strong(name))),
        h.ol.children(
          ...Array.map(days, (day) =>
            h.li
              .key(`${day}`)
              .class(day === 0 && "flow-due")
              .children(
                h.span.class("flow-day").children(day === 0 ? zero : format.offset(day)),
                ...Array.map(lanes, ([lane]) =>
                  h.div.class("flow-lane").children(
                    ...pipe(
                      events,
                      Array.filter((event) => event.day === day && event.lane === lane),
                      Array.map((event) =>
                        h.p
                          .key(keyOf(event))
                          .class("flow-event", event.look)
                          .children(h.span(event.name), event.about !== undefined && h.small(event.about)),
                      ),
                    ),
                  ),
                ),
              ),
          ),
        ),
      )
  );
};
