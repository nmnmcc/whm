/** An amount among the fields of a form that follows from what is filled in there. */
import type { Html } from "effect/ui/html";

import type { Amount } from "#domain/Amount";
import type { Currency } from "#domain/Money";

import { Field } from "./Control.ts";
import type { Wording } from "./Words.ts";

export const Reckoned = <M>(
  h: Html.H<M>,
  words: Wording,
  {
    amount,
    currency,
    label,
    name,
  }: {
    readonly name: string;
    readonly label: string;
    /** None as long as too little is filled in. */
    readonly amount: Amount | null;
    readonly currency: Currency;
  },
) => {
  const id = h.id(name);
  return Field(
    h,
    words,
    { id, label, isRequired: true },
    h.div
      .class("box")
      .children(
        h.output.id(id).children(amount === null ? "–" : words.format.amount({ amount, currency })),
        h.span.class("box-unit").children(currency.code),
      ),
  );
};
