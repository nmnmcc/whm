/** What a project comes to: what was billed of it, what waits to be, and what a timer that runs adds. */
import { Array, type DateTime, Result, Schema } from "effect";
import { Html } from "effect/ui/html";

import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { limitOf, ProjectView, workedIn } from "#domain/Projects";

import { Clock } from "../../Clock.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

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
}

export const sumsOf = (
  { billing, costs: { terms }, time }: Pick<ProjectView, "billing" | "costs" | "time">,
  now: DateTime.Utc,
): Sums => {
  const isHourly = terms._tag === "Hours";
  const rate = isHourly ? (billing?.rate ?? null) : Amount.zero;
  const [billed, rest] = Array.partition(time, (entry) =>
    entry.billableId === null ? Result.fail(entry) : Result.succeed(entry),
  );
  const [running, ended] = Array.partition(rest, (entry) =>
    entry.endedAt === null ? Result.succeed(entry) : Result.fail(entry),
  );
  const sum = (entries: ProjectView["time"]): Sum => {
    const { amount, minutes } = workedIn(entries, rate ?? Amount.zero, now);
    return { minutes, amount: rate === null ? null : amount };
  };
  const unbilled = sum(ended);
  return {
    billed: { minutes: sum(billed).minutes, amount: billing?.billed ?? Amount.zero },
    unbilled:
      terms._tag === "Fixed" && billing?.isPriceBilled === false ? { ...unbilled, amount: terms.amount } : unbilled,
    running: Array.isReadonlyArrayEmpty(running) ? null : sum(running),
  };
};

/** All time that was worked, up to now. */
export const minutesOf = ({ billed, running, unbilled }: Sums): number =>
  billed.minutes + unbilled.minutes + (running?.minutes ?? 0);

/** Whether there is time of a project that can be billed now. */
export const hasBillable = ({ billing, costs, time }: Pick<ProjectView, "billing" | "costs" | "time">): boolean =>
  billing !== null &&
  // Where a price is agreed on for all of it, or nothing, no time is billed.
  costs.terms._tag === "Hours" &&
  Array.some(time, (entry) => entry.endedAt !== null && entry.billableId === null);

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
    const { billed, running, unbilled } = sumsOf(project, clock.now);
    const isHourly = terms._tag === "Hours";
    const timed = (name: string, { minutes }: Sum) => (minutes === 0 ? name : `${name} ${format.worked(minutes)}`);
    const parts: ReadonlyArray<readonly [name: string, about: string | null, amount: Amount.Amount | null]> = [
      ...(billed.amount === Amount.zero && billed.minutes === 0
        ? []
        : [[timed(times.billed, billed), null, billed.amount] as const]),
      ...(terms._tag === "Fixed" && !billing.isPriceBilled
        ? [[times.unbilled, invoicing[terms.invoicing], unbilled.amount] as const]
        : []),
      ...(isHourly ? [[timed(times.unbilled, unbilled), null, unbilled.amount] as const] : []),
      ...(isHourly && running !== null ? [[timed(times.running, running), null, running.amount] as const] : []),
    ];
    const amounts = Array.map([billed, unbilled, ...Array.fromNullishOr(running)], ({ amount }) => amount);
    const known = Array.filter(amounts, (amount) => amount !== null);
    const limit = limitOf(costs);
    return Part(
      h,
      {
        title: own.costs,
        more:
          hasBillable(project) &&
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
