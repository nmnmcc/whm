/** What an order comes to while staff write it. Only the server knows prices, so it is asked for each change. */
import { Array, Option, Result, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { explain, type Failure } from "#components/Failure";
import { Outcome, type Submission, Submit, Wrong } from "#components/Submission";
import { type Wording, Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { CustomerId } from "#domain/Ids";
import { SoldCart } from "#domain/Selling";
import type { CartQuote } from "#domain/Store";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { sumsOf } from "#localization/Sums";

import { queries } from "../../Client.ts";

export class QuoteOrder extends UiHttpApi.QueryService<QuoteOrder>()("staff/QuoteOrder", {
  ...queries,
  group: "selling",
  endpoint: "quote",
}) {}

export const Quoted = Html.component({
  name: "Quoted",
  props: Schema.Struct({
    id: CustomerId,
    /** What is filled in, if anything is. */
    cart: Schema.NullOr(SoldCart),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: {
    quote: {
      query: QuoteOrder,
      args: ({ props: { cart, id }, reads: { words } }) =>
        cart === null ? undefined : { params: { id }, query: { language: words.language }, payload: cart },
      debounce: "300 millis",
    },
  },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries: { quote } }) => quote });

interface Line {
  readonly name: string;
  /** What else there is to say of it, such as for which time it is. */
  readonly details: ReadonlyArray<string>;
  readonly amount: string;
  /** What is missing of it. */
  readonly lacks: string | null;
}

/** Each line of what has a price. The first line of a product says that its domain is missing. */
const linesOf = (
  { format }: Wording,
  { currency, domains, products }: CartQuote,
  isUnnamed: (product: number) => boolean,
  unnamed: string,
): ReadonlyArray<Line> =>
  Array.flatMap([...products, ...domains], ({ lines }, item) =>
    Array.map(lines, ({ amount, details, name }, index) => ({
      name,
      details,
      amount: format.money({ amount, currency }),
      lacks: index === 0 && isUnnamed(item) ? unnamed : null,
    })),
  );

/**
 * What the order comes to as far as it is filled in, what is missing, and the button that places it. The sum and the
 * button stay in sight, beside the form or at the lower edge of a narrow screen.
 */
export const OrderSum = <M>(
  h: Html.H<M>,
  words: Wording,
  { sales: { sell } }: StaffTexts,
  {
    isUnnamed,
    note,
    open,
    quoted,
    submission,
  }: {
    /** Whether the product at this place of the order still needs a domain. */
    readonly isUnnamed: (product: number) => boolean;
    readonly note: string | null;
    /** The names of what has no price yet, as it is not filled in. */
    readonly open: ReadonlyArray<string>;
    /** Nothing as long as nothing is filled in. */
    readonly quoted: AsyncResult.AsyncResult<CartQuote, Failure> | null;
    readonly submission: Submission;
  },
) => {
  const quote = quoted !== null && AsyncResult.isSuccess(quoted) ? quoted.value : null;
  const [totals, parts] = Array.partition(quote === null ? [] : sumsOf(quote, words), (sum) =>
    sum.isTotal ? Result.succeed(sum) : Result.fail(sum),
  );
  const lines: ReadonlyArray<Line> = [
    ...(quote === null ? [] : linesOf(words, quote, isUnnamed, sell.missing.domain)),
    ...Array.map(open, (name) => ({ name, details: [], amount: "", lacks: sell.missing.rest })),
    ...(quote === null || quote.promotion === null
      ? []
      : [
          {
            name: words.messages.document.discount,
            details: [],
            amount: words.format.money({
              amount: Amount.negate(quote.promotion.off),
              currency: quote.currency,
            }),
            lacks: null,
          },
        ]),
    ...Array.map(parts, ({ label, value }) => ({ name: label, details: [], amount: value, lacks: null })),
  ];
  const failure = quoted === null ? Option.none() : AsyncResult.error(quoted);
  return h.section
    .class("card sum")
    .attr("aria-label", sell.sum)
    .children(
      h.div
        .class("stack sum-lines")
        .children(
          h.h2(sell.sum),
          quoted === null && Array.isReadonlyArrayEmpty(open)
            ? h.p.class("faint").children(sell.incomplete)
            : h.ul
                .class("brief")
                .children(
                  ...Array.map(lines, ({ amount, details, lacks, name }, index) =>
                    h.li
                      .key(`${index}`)
                      .children(
                        h.div.children(
                          h.span.class("written").children(name),
                          ...Array.map(details, (detail) => h.p.key(detail).class("faint small").children(detail)),
                          lacks !== null && h.p.class("faint small").children(lacks),
                        ),
                        h.span.class("number").children(amount),
                      ),
                  ),
                ),
          note !== null && h.p.class("faint").children(note),
        ),
      h.div.class("sum-bar").children(
        // What came of pressing the button says the same as the price, and more.
        submission._tag === "Failed"
          ? Outcome(h, words, submission)
          : Option.getOrNull(Option.map(failure, (why) => Wrong(h, explain(why, words)))),
        h.div
          .attrs({ "aria-live": "polite", "aria-busy": quoted?.waiting === true ? "true" : undefined })
          .children(
            ...Array.map(totals, ({ label, value }) =>
              h.p.key(label).class("sum-total").children(h.span(label), h.strong.class("figure").children(value)),
            ),
          ),
        Submit(h, sell.submit, submission),
      ),
    );
};
