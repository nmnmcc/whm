/** Leads to the cart, and says how much is in it. */
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Icon } from "#components/Icon";
import { Words } from "#components/Words";

import { Basket, countOf } from "./Basket.ts";
import { cartHref } from "./CartSheet.ts";
import { Texts } from "./Texts.ts";

export const CartLink = Html.component({
  name: "CartLink",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, basket: Basket },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { basket, texts, words } = h.reads;
    const count = words.format.count(countOf(basket.contents));
    return h.a
      .class("cart")
      .attrs({
        href: cartHref,
        "aria-haspopup": "dialog",
        // A number alone says nothing to those who hear it.
        "aria-label": count.value === 0 ? texts.store.cart.title : texts.store.cart.holding(count),
        title: texts.store.cart.title,
      })
      .children(Icon(h, "cart"), count.value > 0 && h.span.class("count").children(count.text));
  },
});
