/** What happens to a renewal that nobody pays, along the days around the one on which it is due. */
import { Array, Order, pipe, Record, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import { type FlowDay, flowOf, type FlowRules, type FlowStep } from "#domain/Pursuit";
import { Renewed } from "#domain/Settings";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

const lanes = ["mails", "charges", "services"] as const;
type Lane = (typeof lanes)[number];

const laneOf: Readonly<Record<FlowStep, Lane>> = {
  invoice: "mails",
  reminder: "mails",
  notice: "mails",
  charge: "charges",
  late_fee: "charges",
  suspension: "services",
  termination: "services",
  cancellation: "services",
  expiry: "services",
};

/** Something on one of the days. */
interface Event extends FlowDay {
  /** What it happens to. */
  readonly what: ReadonlyArray<Renewed>;
}

const eventsOf = (rules: FlowRules): ReadonlyArray<Event> =>
  pipe(
    Renewed.literals,
    Array.flatMap((what) => Array.map(flowOf(rules, what), (at) => ({ ...at, what }))),
    Array.groupBy(({ day, step }) => `${step} ${day}`),
    Record.values,
    Array.map((alike) => ({ ...Array.headNonEmpty(alike), what: Array.map(alike, Struct.get("what")) })),
  );

const keyOf = ({ day, step, what }: Event) => `${step} ${day} ${Array.join(what, " ")}`;

/** Between two days far from each other is no more room than for so many. */
const longest = 14;

export const stepName = ({ messages }: Pick<Wording, "messages">, texts: StaffTexts, step: FlowStep): string =>
  step === "invoice" ? texts.setup.settings.flow.invoice : messages.vocabulary.pursuitStep[step];

export const nameOfRenewed = ({ setup, titles }: StaffTexts, what: Renewed): string =>
  what === "domains" ? titles.Domains : setup.settings.flow.renewed[what];

export const FlowTimeline = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  /** The rules that hold, and those that are to hold. What only one of them does looks different. */
  rules: { readonly now: FlowRules; readonly next: FlowRules },
) => {
  const { format } = words;
  const own = texts.setup.settings.flow;
  const [now, next] = [eventsOf(rules.now), eventsOf(rules.next)];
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
      .attrs({ tabindex: "0", role: "group", "aria-label": texts.settings.section.flow })
      .style({ "--days": Array.join(columns, " ") })
      .children(
        h.div
          .class("flow-lanes")
          .attr("aria-hidden", "true")
          .children(h.span(), ...Array.map(lanes, (lane) => h.strong(own.lanes[lane]))),
        h.ol.children(
          ...Array.map(days, (day) =>
            h.li
              .key(`${day}`)
              .class(day === 0 && "flow-due")
              .children(
                h.span.class("flow-day").children(day === 0 ? own.due : format.offset(day)),
                ...Array.map(lanes, (lane) =>
                  h.div.class("flow-lane").children(
                    ...pipe(
                      events,
                      Array.filter((event) => event.day === day && laneOf[event.step] === lane),
                      Array.map((event) =>
                        h.p
                          .key(keyOf(event))
                          .class("flow-event", event.look)
                          .children(
                            h.span(stepName(words, texts, event.step)),
                            // All are invoiced on the same day, unless this says something else.
                            event.step === "invoice" &&
                              event.what.length < Renewed.literals.length &&
                              h.small(format.list(Array.map(event.what, (what) => nameOfRenewed(texts, what)))),
                          ),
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
