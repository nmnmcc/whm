/** What the pages have in common on which a running service gets another plan, another term or other options. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Amount from "#domain/Amount";
import { Refused } from "#domain/Errors";
import type { Money } from "#domain/Money";
import type { ChangeQuote } from "#domain/Upgrades";

import { explain, type Failure } from "./Failure.ts";
import { Loaded } from "./Loaded.ts";
import { Table } from "./Table.ts";
import type { Wording } from "./Words.ts";

const isRefused = Schema.is(Refused);

/** What is on offer for a service. The rules may forbid it for a while, which is a note and no failure. */
export const Offered = <M, A, C extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  result: AsyncResult.AsyncResult<A, Failure>,
  view: (value: A) => C,
) =>
  Option.match(Option.filter(AsyncResult.error(result), isRefused), {
    onNone: () => Loaded(h, words, result, view),
    onSome: (refused) => h.p.class("faint").children(explain(refused, words)),
  });

/** What a customer and staff are told differently. */
interface Sides {
  readonly asInvoice: (amount: string) => string;
  readonly asCredit: (amount: string) => string;
}

/** When a change is made, and who gets money for it. */
const consequenceOf = ({ format, messages }: Wording, own: Sides, { amount, currency }: Money): string =>
  amount > 0
    ? own.asInvoice(format.money({ amount, currency }))
    : amount < 0
      ? own.asCredit(format.money({ amount: Amount.negate(amount), currency }))
      : messages.common.change.atOnce;

/** The plans and terms that a service can have instead, each with the button that takes it. */
export const ChangeTable = <M, C extends View.Content<M, any>>(
  h: Html.H<M>,
  words: Wording,
  own: Sides,
  changes: ReadonlyArray<ChangeQuote>,
  button: (change: ChangeQuote, doubt: { readonly question: string; readonly consequence: string }) => C,
) => {
  const { format, messages } = words;
  const { change: texts } = messages.common;
  const { cycle: cycles } = messages.vocabulary;
  return Table(h, words, {
    rows: changes,
    key: (change) => `${change.product.id} ${change.cycle}`,
    empty: { text: texts.none, add: null },
    columns: [
      { name: texts.plan, cell: (change) => words.translate(change.product.name) },
      { name: texts.cycle, cell: (change) => cycles[change.cycle] },
      { name: texts.after, needsName: true, cell: (change) => format.money(change.recurring), isNumber: true },
      {
        name: texts.dueNow,
        needsName: true,
        cell: ({ due }) => (due.amount > 0 ? format.money(due) : null),
        isNumber: true,
      },
      {
        name: null,
        cell: (change) =>
          button(change, {
            question: texts.question(words.translate(change.product.name), cycles[change.cycle]),
            consequence: consequenceOf(words, own, change.due),
          }),
      },
    ],
  });
};

/** What a change costs that was put together in a form. */
export const ChangePrice = <M>(
  h: Html.H<M>,
  words: Wording,
  own: Sides,
  result: AsyncResult.AsyncResult<ChangeQuote, Failure>,
) =>
  h.div
    .class("card stack")
    .attr("aria-live", "polite")
    .children(
      Offered(h, words, result, ({ cycle, due, recurring }) =>
        h.div
          .class("stack")
          .children(
            recurring.amount > 0 &&
              h.p(
                h.span.class("faint").children(`${words.messages.common.change.after} `),
                h.strong.children(words.format.money(recurring)),
                h.span.class("faint").children(` · ${words.messages.vocabulary.cycle[cycle]}`),
              ),
            h.p(consequenceOf(words, own, due)),
          ),
      ),
    );
