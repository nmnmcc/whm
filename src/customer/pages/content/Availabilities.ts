/** How each server was in the last days: a bar for each of them, and the share of the time without an outage. */
import { Array, type DateTime } from "effect";
import type { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Day } from "#components/Show";
import type { Wording } from "#components/Words";
import { type Availability, availabilityOf, type DayState } from "#domain/Availability";
import type { NetworkServer } from "#domain/NetworkIssues";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

const states = ["fine", "outage", "maintenance"] as const satisfies ReadonlyArray<DayState>;

export const Availabilities = <M>(
  h: Html.H<M>,
  words: Wording,
  { status: own }: CustomerTexts["content"],
  servers: ReadonlyArray<NetworkServer>,
  now: DateTime.Utc,
) => {
  const { format, messages } = words;
  const names: Readonly<Record<DayState, string>> = { ...messages.vocabulary.issueKind, fine: own.fine };
  const Bars = ({ days }: Availability) => {
    /** What the bars show, for whoever does not see them. */
    const told = Array.flatMap(["outage", "maintenance"] as const, (state) => {
      const those = Array.filter(days, (one) => one.state === state);
      return Array.isReadonlyArrayEmpty(those)
        ? []
        : [own.on(names[state], format.list(Array.map(those, ({ day }) => format.day(day))))];
    });
    return h.div
      .class("uptime")
      .attrs({ role: "img", "aria-label": Array.isReadonlyArrayEmpty(told) ? own.fine : Array.join(told, "\n") })
      .children(
        ...Array.map(days, ({ day, state }) =>
          h.span
            .key(day)
            .class("uptime-day", state !== "fine" && `uptime-${state}`)
            .attr("title", state === "fine" ? format.day(day) : own.on(names[state], format.day(day))),
        ),
      );
  };
  return Part(
    h,
    {
      title: own.availability,
      more: h.ul
        .class("row uptime-names")
        .children(
          ...Array.map(states, (state) =>
            h.li.key(state).children(h.span.class("uptime-day", state !== "fine" && `uptime-${state}`), names[state]),
          ),
        ),
    },
    h.div.class("availabilities").children(
      ...Array.map(servers, ({ disturbances, id, name }) => {
        const availability = availabilityOf(disturbances, format.here(now));
        return h.div
          .key(id)
          .class("availability")
          .children(
            h.h3(name),
            h.span(format.rate(availability.rate)),
            Bars(availability),
            ...Array.map(
              Array.getSomes([Array.head(availability.days), Array.last(availability.days)]),
              ({ day }, index) =>
                h.span
                  .key(`${index}`)
                  .class("small faint")
                  .children(Day(h, words, day)),
            ),
          );
      }),
    ),
  );
};
