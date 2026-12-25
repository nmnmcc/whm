/** States of the things in a list as its views, each with how many are in it, where that is known. */
import { Array, Struct } from "effect";

import type { Mood } from "#components/Show";
import type { ViewLink } from "#components/Views";
import type { Wording } from "#components/Words";
import type { TranslationState } from "#domain/Translations";

/** How texts look that have come so far in a language. */
export const translationMoods = {
  original: "info",
  current: "good",
  outdated: "warn",
  incomplete: "warn",
  missing: "quiet",
} as const satisfies Readonly<Record<TranslationState, Mood>>;

/** All of the list, and one view for each of some states. */
export const stateViews = <State extends string>(
  { format, messages: { common } }: Wording,
  {
    all,
    counts,
    href,
    names,
    now,
  }: {
    /** The states in the order of the views, as people read them. */
    readonly names: Readonly<Record<State, string>>;
    readonly counts: Partial<Readonly<Record<NoInfer<State>, number>>>;
    /** How many there are of all, where that says something. */
    readonly all?: number | undefined;
    /** What the list shows now, which can also be a state that has no view. */
    readonly now: string | undefined;
    /** The list with nothing but what is in a state, or with everything. */
    readonly href: (state?: NoInfer<State>) => string;
  },
): Array.NonEmptyReadonlyArray<ViewLink<never> & { readonly href: string }> => [
  {
    label: common.all,
    count: all === undefined ? undefined : format.number(all),
    isCurrent: now === undefined,
    href: href(),
  },
  ...Array.map(Struct.keys(names), (state) => {
    const count = counts[state];
    return {
      label: names[state],
      count: count === undefined ? undefined : format.number(count),
      isCurrent: now === state,
      href: href(state),
    };
  }),
];
