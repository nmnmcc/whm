/** What the list and the page of a change or cancellation both say of it. */
import type { Html } from "effect/ui/html";

import { Status } from "#components/Show";
import type { Wording } from "#components/Words";
import { Transition, type TransitionEntry, type TransitionState } from "#domain/Transitions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { counted } from "#localization/Counted";

import { differencesOf } from "./Differences.ts";

/** What it is called: from what to what, or whose end it is. */
export const transitionTitle = (
  words: Wording,
  { sales: { transitions: own } }: StaffTexts,
  { what }: Pick<TransitionEntry, "what">,
): string =>
  Transition.match(what, {
    Change: ({ from, to }) => {
      const [{ from: old, to: next }] = differencesOf(words, from, to);
      return old === null || next === null ? (next ?? old ?? "–") : own.becomes(old, next);
    },
    Cancellation: ({ plan }) => own.ends(counted(words, words.translate(plan.product), plan.quantity)),
  });

const moods = { scheduled: "info", unpaid: "warn", done: "good", withdrawn: "quiet" } as const;

export const TransitionBadge = <M>(h: Html.H<M>, { sales }: StaffTexts, state: TransitionState) =>
  Status(h, moods[state], sales.transitions.states[state]);
