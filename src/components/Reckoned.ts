/** An amount among the fields of a form that follows from what is filled in there. */
import type { Html } from "effect/ui/html";

import type { Amount } from "#domain/Amount";
import type { Currency } from "#domain/Money";

import { Settled } from "./Settled.ts";
import type { Wording } from "./Words.ts";

export const Reckoned = <M>(
  h: Html.H<M>,
  words: Wording,
  {
    amount,
    currency,
    ...named
  }: {
    readonly name: string;
    readonly label: string;
    /** None as long as too little is filled in. */
    readonly amount: Amount | null;
    readonly currency: Currency;
  },
) =>
  Settled(h, words, {
    ...named,
    value: amount === null ? "" : words.format.amount({ amount, currency }),
    unit: currency.code,
  });
