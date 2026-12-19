/** What a configuration costs, while it is made. Only the server knows prices, so it is asked for each change. */
import { Array, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { Cart } from "#domain/Cart";
import { Look } from "#domain/Store";

import { Texts } from "../../Texts.ts";
import { QuoteCart } from "./Queries.ts";
import { laterOf } from "./Quoted.ts";

export const Price = Html.component({
  name: "Price",
  props: Schema.Struct({ cart: Cart, look: Look }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    quote: {
      query: QuoteCart,
      args: ({ props: { cart, look } }) => ({ query: look, payload: cart }),
      debounce: "300 millis",
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { store } = texts;
      const { format } = words;
      return h.div
        .class("card stack")
        .attr("aria-live", "polite")
        .children(
          Loaded(h, words, h.queries.quote, (quote) => {
            const { currency, products, taxes, total } = quote;
            const money = (amount: typeof total) => format.money({ amount, currency });
            return h.div.class("stack").children(
              h.p.class("row-apart").children(h.span(store.today), h.strong.class("figure").children(money(total))),
              Array.isReadonlyArrayNonEmpty(taxes) &&
                h.p
                  .class("faint small")
                  .children(
                    store.taxed(format.list(Array.map(taxes, ({ amount, name }) => `${name} ${money(amount)}`))),
                  ),
              ...Array.flatMap(products, ({ cycle, renewal }, index) =>
                renewal === null
                  ? []
                  : [
                      h.p
                        .key(`${index}`)
                        .class("faint small")
                        .children(laterOf(store, quote, store.price[cycle](money(renewal)))),
                    ],
              ),
            );
          }),
        );
    },
  })
  .pipe(Component.provide(QuoteCart.layer));
