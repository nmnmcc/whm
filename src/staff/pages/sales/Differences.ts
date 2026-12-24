/** What is different about a service once it is changed: each time what it was, and what it becomes. */
import { Array, pipe } from "effect";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import type { ServicePlan } from "#domain/Transitions";
import { counted } from "#localization/Counted";

interface Difference {
  /** Nothing if it had none of that before. */
  readonly from: string | null;
  readonly to: string | null;
}

/** What was chosen for each option. */
export const optionTexts = ({ format, translate }: Wording, { options }: Pick<ServicePlan, "options">) =>
  Array.map(options, ({ kind, name, quantity, value }) => ({
    name: translate(name),
    value: kind === "quantity" ? format.number(quantity) : translate(value),
  }));

/** Of its product, its cycle and its options only what changes. If nothing does, there is only the product. */
export const differencesOf = (
  words: Wording,
  from: ServicePlan,
  to: ServicePlan,
): Array.NonEmptyReadonlyArray<Difference> => {
  const { format, messages, translate } = words;
  const { cycle: cycles } = messages.vocabulary;
  const productOf = ({ product, quantity }: ServicePlan) => counted(words, translate(product), quantity);
  const cycleOf = ({ cycle, recurring }: ServicePlan) => messages.common.about(cycles[cycle], format.money(recurring));
  const before = optionTexts(words, from);
  const after = optionTexts(words, to);
  const textIn = (options: typeof before, name: string) =>
    // With its name, as "yes" alone would say nothing.
    Array.flatMap(options, (option) => (option.name === name ? [messages.common.about(name, option.value)] : []))[0] ??
    null;
  const all: ReadonlyArray<Difference> = [
    { from: productOf(from), to: productOf(to) },
    ...(from.cycle === to.cycle ? [] : [{ from: cycleOf(from), to: cycleOf(to) }]),
    // Another product has options of its own, which the page of the service shows.
    ...(productOf(from) === productOf(to)
      ? pipe(
          Array.map([...before, ...after], ({ name }) => name),
          Array.dedupe,
          Array.map((name) => ({ from: textIn(before, name), to: textIn(after, name) })),
        )
      : []),
  ];
  const changed = Array.filter(all, (one) => one.from !== one.to);
  return Array.isReadonlyArrayNonEmpty(changed) ? changed : [{ from: null, to: productOf(to) }];
};

/** What it was is struck through, and what it becomes stands after it. */
export const Differences = <M>(h: Html.H<M>, words: Wording, from: ServicePlan, to: ServicePlan) =>
  h.div.children(
    ...Array.map(differencesOf(words, from, to), (one) =>
      h.div
        .key(`${one.from} ${one.to}`)
        .children(one.from !== null && h.s.class("faint").children(one.from), " ", one.to ?? "–"),
    ),
  );
