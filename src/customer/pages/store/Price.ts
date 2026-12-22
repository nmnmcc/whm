/** What a configuration costs, while it is made. Only the server knows prices, so it is asked for each change. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";

import type { Failure } from "#components/Failure";
import { Outcome, type Submission, Submit, Wrong } from "#components/Submission";
import type { Wording } from "#components/Words";
import { Cart } from "#domain/Cart";
import { type CartQuote, Look } from "#domain/Store";

import { QuoteCart } from "./Queries.ts";
import { laterOf, Ordered, refusalOf } from "./Quoted.ts";
import type { StoreTexts } from "./Shelf.ts";

export const Price = Html.component({
  name: "Price",
  props: Schema.Struct({
    /** Nothing as long as something in the form has no price. */
    cart: Schema.NullOr(Cart),
    look: Look,
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    quote: {
      query: QuoteCart,
      args: ({ props: { cart, look } }) => (cart === null ? undefined : { query: look, payload: cart }),
      debounce: "300 millis",
    },
  },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries }) => queries.quote });

/** What is paid again and again after today, for products and for domains. */
export const renewalsOf = (
  { format }: Wording,
  texts: StoreTexts,
  { currency, domains, products }: CartQuote,
  cart: Cart,
): ReadonlyArray<string> => [
  ...Array.flatMap(products, ({ cycle, renewal }) =>
    renewal === null ? [] : [texts.price[cycle](format.money({ amount: renewal, currency }))],
  ),
  ...Array.zipWith(domains, cart.domains, ({ renewal }, { years }) =>
    texts.domain.term(format.money({ amount: renewal, currency }), format.count(years)),
  ),
];

/**
 * What would come into the cart, what that costs today and later, and the button that puts it there. The sum and the
 * button stay in sight, beside the form or at the lower edge of a narrow screen.
 */
export const Estimate = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  {
    cart,
    quoted,
    submission,
  }: {
    readonly cart: Cart | null;
    readonly quoted: AsyncResult.AsyncResult<CartQuote, Failure>;
    readonly submission: Submission;
  },
) => {
  const { format } = words;
  const quote = AsyncResult.isSuccess(quoted) ? quoted.value : null;
  const money = ({ currency }: CartQuote, amount: CartQuote["total"]) => format.money({ amount, currency });
  const later = quote === null || cart === null ? [] : renewalsOf(words, texts, quote, cart);
  return h.section
    .class("card sum")
    .attr("aria-label", texts.cart.sum)
    .children(
      quote !== null && h.div.class("stack sum-lines").children(h.h2(texts.cart.sum), Ordered(h, words, quote)),
      h.div.class("sum-bar").children(
        // What came of pressing the button says the same as the price, and more.
        submission._tag === "Failed"
          ? Outcome(h, words, submission)
          : Option.getOrNull(Option.map(refusalOf(words, quoted), ({ text }) => Wrong(h, text))),
        h.div
          .attrs({ "aria-live": "polite", "aria-busy": quoted.waiting ? "true" : undefined })
          .children(
            h.p
              .class("sum-total")
              .children(
                h.span(texts.today),
                h.strong.class("figure").children(quote === null ? "–" : money(quote, quote.total)),
              ),
            quote !== null &&
              Array.isReadonlyArrayNonEmpty(quote.taxes) &&
              h.p
                .class("faint small")
                .children(
                  texts.taxed(
                    format.list(Array.map(quote.taxes, ({ amount, name }) => `${name} ${money(quote, amount)}`)),
                  ),
                ),
            quote !== null &&
              Array.isReadonlyArrayNonEmpty(later) &&
              h.p.class("faint small").children(laterOf(texts, quote, format.list(later))),
          ),
        Submit(h, texts.put, submission),
      ),
    );
};
