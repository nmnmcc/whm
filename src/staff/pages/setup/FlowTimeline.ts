/** What happens to a renewal that nobody pays, along the days around the one on which it is due. */
import { Array, pipe, Record, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import { flowOf, type FlowRules, type FlowStep } from "#domain/Pursuit";
import { Renewed } from "#domain/Settings";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { type DayEvent, DayLine } from "./DayLine.ts";

type Lane = "charges" | "mails" | "services";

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

export const stepName = ({ messages }: Pick<Wording, "messages">, texts: StaffTexts, step: FlowStep): string =>
  step === "invoice" ? texts.setup.settings.flow.invoice : messages.vocabulary.pursuitStep[step];

export const nameOfRenewed = ({ setup, titles }: StaffTexts, what: Renewed): string =>
  what === "domains" ? titles.Domains : setup.settings.flow.renewed[what];

export const FlowTimeline = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  rules: { readonly now: FlowRules; readonly next: FlowRules },
) => {
  const own = texts.setup.settings.flow;
  /** What happens to several kinds of renewals on the same day is one event. */
  const eventsOf = (some: FlowRules): ReadonlyArray<DayEvent<Lane>> =>
    pipe(
      Renewed.literals,
      Array.flatMap((what) => Array.map(flowOf(some, what), (at) => ({ ...at, what }))),
      Array.groupBy(({ day, step }) => `${step} ${day}`),
      Record.values,
      Array.map((alike) => {
        const { day, step } = Array.headNonEmpty(alike);
        const what = Array.map(alike, Struct.get("what"));
        // All are invoiced on the same day, unless this says something else.
        const isAll = step !== "invoice" || what.length === Renewed.literals.length;
        return {
          lane: laneOf[step],
          day,
          key: `${step} ${Array.join(what, " ")}`,
          name: stepName(words, texts, step),
          about: isAll ? undefined : words.format.list(Array.map(what, (one) => nameOfRenewed(texts, one))),
        };
      }),
    );
  return DayLine(h, words, {
    label: texts.settings.section.flow,
    lanes: [
      ["mails", own.lanes.mails],
      ["charges", own.lanes.charges],
      ["services", own.lanes.services],
    ],
    zero: own.due,
    now: eventsOf(rules.now),
    next: eventsOf(rules.next),
  });
};
