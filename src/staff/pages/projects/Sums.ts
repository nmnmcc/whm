/** What a project comes to: what was billed of it, what waits to be, and what a timer that runs adds. */
import { Array, type DateTime, Record, Schema } from "effect";
import { Html } from "effect/ui/html";

import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { limitOf, minutesIn, ProjectView, stateOfTime, type TimeState, workedIn } from "#domain/Projects";

import { Clock } from "../../Clock.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

type Entry = ProjectView["time"][number];
type Costing = Pick<ProjectView, "billing" | "costs" | "time">;

/** Time, and what it costs, which is not known as long as nobody has said what an hour costs. */
interface Sum {
  readonly minutes: number;
  readonly amount: Amount.Amount | null;
}

export interface Sums {
  readonly billed: Sum;
  readonly unbilled: Sum;
  /** None while no timer runs. */
  readonly running: Sum | null;
  /** How many minutes cost nothing, where others do. */
  readonly free: number;
}

const inState = (time: ReadonlyArray<Entry>, state: TimeState) =>
  Array.filter(time, (entry) => stateOfTime(entry) === state);

/** What an hour costs, which is not said of a project whose time is not billed. */
const rateOf = ({ billing, costs: { terms } }: Costing) =>
  terms._tag === "Hours" ? (billing?.rate ?? null) : Amount.zero;

export const sumsOf = (project: Costing, now: DateTime.Utc): Sums => {
  const { billing, costs, time } = project;
  const { terms } = costs;
  const rate = rateOf(project);
  const sum = (entries: ReadonlyArray<Entry>): Sum => {
    const { amount, minutes } = workedIn(entries, rate ?? Amount.zero, now);
    return { minutes, amount: rate === null ? null : amount };
  };
  const unbilled = sum(inState(time, "unbilled"));
  const running = inState(time, "running");
  return {
    billed: { minutes: sum(inState(time, "billed")).minutes, amount: billing?.billed ?? Amount.zero },
    unbilled:
      terms._tag === "Fixed" && billing?.isPriceBilled === false ? { ...unbilled, amount: terms.amount } : unbilled,
    running: Array.isReadonlyArrayEmpty(running) ? null : sum(running),
    free: sum(inState(time, "free")).minutes,
  };
};

/** All time that was worked, up to now. */
export const minutesOf = ({ billed, free, running, unbilled }: Sums): number =>
  billed.minutes + unbilled.minutes + (running?.minutes ?? 0) + free;

/** The tasks that have time that can be billed now, each with its entries. */
export const billableIn = ({ billing, costs, time }: Costing): ReadonlyArray<Array.NonEmptyReadonlyArray<Entry>> =>
  // Where a price is agreed on for all of it, or nothing, no time is billed.
  billing === null || costs.terms._tag !== "Hours"
    ? []
    : Record.values(Array.groupBy(inState(time, "unbilled"), ({ taskId }): string => taskId ?? ""));

/**
 * What each entry comes to. The minutes of a task are billed together, so that what they come to is shared among its
 * entries. None is said of time that costs nothing, or that nobody knows the price of.
 */
export const amountsIn = (project: Costing, now: DateTime.Utc): Readonly<Record<string, Amount.Amount>> => {
  const rate = project.costs.terms._tag === "Hours" ? rateOf(project) : null;
  const { time } = project;
  const priced = (entries: ReadonlyArray<Entry>, hourly: Amount.Amount) =>
    Array.flatMap(Record.values(Array.groupBy(entries, ({ taskId }): string => taskId ?? "")), (together) => {
      const shares = Amount.allocate(
        workedIn(together, hourly, now).amount,
        Array.map(together, ({ span }) => minutesIn(span, now)),
      );
      return Array.zipWith(together, shares, ({ id }, amount) => [id, amount] as const);
    });
  return Record.fromEntries([
    ...Array.flatMap(time, ({ billed, id }) => (billed === null ? [] : [[id, billed.amount] as const])),
    ...(rate === null ? [] : [...priced(inState(time, "unbilled"), rate), ...priced(inState(time, "running"), rate)]),
  ]);
};

export const ProjectSums = Html.component({
  name: "ProjectSums",
  props: Schema.Struct({ project: ProjectView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, clock: Clock },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { clock, texts, words } = h.reads;
    const { format, messages } = words;
    const { invoicing, projectTerms } = messages.vocabulary;
    const { project: own, time: times } = texts.projects;
    const { project } = h.props;
    const { billing, costs, id } = project;
    const { terms } = costs;
    if (billing === null) return h.div.attr("hidden", "");
    const money = (amount: Amount.Amount | null) =>
      amount === null ? "–" : format.money({ amount, currency: billing.currency });
    const { billed, free, running, unbilled } = sumsOf(project, clock.now);
    const isHourly = terms._tag === "Hours";
    const timed = (name: string, { minutes }: Pick<Sum, "minutes">) =>
      minutes === 0 ? name : `${name} ${format.worked(minutes)}`;
    const parts: ReadonlyArray<readonly [name: string, about: string | null, amount: Amount.Amount | null]> = [
      ...(billed.amount === Amount.zero && billed.minutes === 0
        ? []
        : [[timed(times.billed, billed), null, billed.amount] as const]),
      ...(terms._tag === "Fixed" && !billing.isPriceBilled
        ? [[times.unbilled, invoicing[terms.invoicing], unbilled.amount] as const]
        : []),
      ...(isHourly ? [[timed(times.unbilled, unbilled), null, unbilled.amount] as const] : []),
      ...(isHourly && running !== null ? [[timed(times.running, running), null, running.amount] as const] : []),
      ...(isHourly && free > 0 ? [[timed(times.free, { minutes: free }), null, Amount.zero] as const] : []),
    ];
    const amounts = Array.map([billed, unbilled, ...Array.fromNullishOr(running)], ({ amount }) => amount);
    const known = Array.filter(amounts, (amount) => amount !== null);
    const limit = limitOf(costs);
    return Part(
      h,
      {
        title: own.costs,
        more:
          Array.isReadonlyArrayNonEmpty(billableIn(project)) &&
          Opening(h, {
            props: {
              label: texts.projects.forms.bill,
              look: "text",
              href: StaffRoute.Project.href({ params: { id }, search: { form: "bill" } }),
              needs: "projects.bill",
            },
          }),
      },
      h.ul.class("brief").children(
        ...Array.map(parts, ([name, about, amount]) =>
          h.li
            .key(name)
            .children(
              h.div.children(name, about !== null && h.p.class("faint small").children(about)),
              h.span.class("number").children(money(amount)),
            ),
        ),
        // Neither says what it costs, as nothing is billed of it.
        !isHourly && terms._tag !== "Fixed" && h.li.key(terms._tag).children(h.span(projectTerms[terms._tag])),
      ),
      h.p
        .class("sum-total")
        .children(
          h.span(messages.document.total),
          h.strong.class("figure").children(money(known.length === amounts.length ? Amount.sumAll(known) : null)),
        ),
      limit !== null && h.p.class("faint small").children(messages.common.about(own.limit, money(limit))),
    );
  },
});
