/** What an order comes to: its lines, what is due for them, and what is paid again and again after that. */
import { Array, Option, pipe } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import * as Cycle from "#domain/Cycle";
import type { CartQuote } from "#domain/Store";

import { type Line, LineEntry, type Removal } from "./Lines.ts";
import { Entry } from "./Quoted.ts";
import type { StoreTexts } from "./Shelf.ts";

/** What the taxes of an order are called, whether they are in its prices or come on top. */
export const taxName = (
  { format }: Wording,
  texts: StoreTexts,
  { taxInclusive }: Pick<CartQuote, "taxInclusive">,
  { name, rate }: CartQuote["taxes"][number],
): string => {
  // The name of one that nobody pays says why.
  const tax = rate === 0 ? name : texts.tax(name, format.rate(rate));
  return taxInclusive ? texts.taxed(tax) : tax;
};

/** How often something is paid, such as "Monthly". Domains can be had for more years than anything else. */
const everyText = ({ format, messages }: Wording, { bill }: StoreTexts, months: number): string =>
  pipe(
    Array.findFirst(Cycle.Recurring.literals, (cycle) => Cycle.monthsOf(cycle) === months),
    Option.match({
      onNone: () => bill.years(format.count(months / 12)),
      onSome: (cycle) => messages.vocabulary.cycle[cycle],
    }),
  );

const laterText = (words: Wording, texts: StoreTexts, { from, months, until }: CartQuote["later"][number]): string => {
  const every = everyText(words, texts, months);
  return until === null
    ? texts.bill.from(every, words.format.day(from))
    : texts.bill.during(every, words.format.span({ from, until }));
};

/** What is paid again and again, and what all of the first year comes to, where a page tells more about that. */
export const Later = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  { currency, later, year }: CartQuote,
  toYear: string | null = null,
) => {
  const money = (amount: Amount.Amount) => words.format.money({ amount, currency });
  return (
    Array.isReadonlyArrayNonEmpty(later) &&
    h.div.children(
      h.p.class("faint small").children(texts.bill.renewals),
      h.ul
        .class("brief")
        .children(
          ...Array.map(later, (each, index) => Entry(h, `${index}`, laterText(words, texts, each), money(each.amount))),
          toYear !== null &&
            h.li
              .key("year")
              .children(
                h.a.attr("href", toYear).children(texts.bill.year),
                h.span.class("number").children(money(year.total)),
              ),
        ),
    )
  );
};

/** What a promotion takes off, if it counts, and what the taxes are. */
export const Changes = <M>(h: Html.H<M>, words: Wording, texts: StoreTexts, quote: CartQuote) => {
  const { currency, promotion, taxes } = quote;
  const money = (amount: Amount.Amount) => words.format.money({ amount, currency });
  return [
    promotion !== null &&
      promotion.refusal === null &&
      Entry(h, "promotion", promotion.code, money(Amount.negate(promotion.off))),
    ...Array.map(taxes, (tax, index) =>
      Entry(h, `tax ${index}`, taxName(words, texts, quote, tax), money(tax.amount)).class("faint"),
    ),
  ] as const;
};

/** What there is to pay now. */
export const Due = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { bill }: StoreTexts,
  quote: Pick<CartQuote, "currency" | "total"> | null,
  isWaiting: boolean,
) =>
  h.p
    .class("order-due")
    .attrs({ "aria-live": "polite", "aria-busy": isWaiting ? "true" : undefined })
    .children(
      h.span(bill.due),
      h.strong(quote === null ? "–" : format.money({ amount: quote.total, currency: quote.currency })),
    );

export const OrderSum = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  {
    isWaiting,
    lines,
    onRemove = null,
    quote,
    referral = null,
    toEdit = null,
    toYear = null,
  }: {
    readonly lines: ReadonlyArray<Line>;
    /** What takes one of them out, where the page can do that. */
    readonly onRemove?: ((removal: Removal) => M) | null;
    /** Nothing as long as nobody can say what it costs. */
    readonly quote: CartQuote | null;
    readonly isWaiting: boolean;
    /** Who has brought the customer, and what takes that back. */
    readonly referral?: { readonly code: string; readonly removed: M } | null | undefined;
    /** Where all of it can be changed. */
    readonly toEdit?: string | null;
    /** Where the costs of the first year are told one by one. */
    readonly toYear?: string | null;
  },
  ...ways: C
) => {
  const { bill, cart } = texts;
  const { common } = words.messages;
  const brought = referral === null ? null : bill.referral(referral.code);
  return h.section
    .class("order-sum")
    .attr("aria-label", bill.title)
    .children(
      toEdit === null
        ? h.h2(bill.title)
        : h.div.class("row-apart").children(h.h2(bill.title), h.a.attr("href", toEdit).children(common.edit)),
      (quote !== null || Array.isReadonlyArrayNonEmpty(lines)) &&
        h.ul
          .class("brief")
          .children(
            ...Array.map(lines, (line) => LineEntry(h, words, texts, line, onRemove)),
            referral !== null &&
              brought !== null &&
              h.li
                .key("referral")
                .children(
                  h.span.class("written").children(brought),
                  Button(h, { label: common.takeOut, look: "text", onPress: referral.removed }).attr(
                    "aria-label",
                    cart.remove(brought),
                  ),
                ),
            ...(quote === null ? [] : Changes(h, words, texts, quote)),
          ),
      Due(h, words, texts, quote, isWaiting),
      quote !== null && Later(h, words, texts, quote, toYear),
      ...ways,
    );
};
