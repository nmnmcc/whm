/** What a configuration costs, while it is made. Only the server knows prices, so it is asked for each change. */
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Cart } from "#domain/Cart";
import { Look } from "#domain/Store";

import { QuoteCart } from "./Queries.ts";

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
