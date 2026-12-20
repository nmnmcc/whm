/** Leads to the cart, and says how much is in it. */
import { Badge } from "@nmnmcc/material/Badge";
import { Icon } from "@nmnmcc/material/Icon";
import { Ripple } from "@nmnmcc/material/Ripple";
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Words } from "#components/Words";

import { Basket, countOf } from "./Basket.ts";
import { CustomerRoute } from "./routes.ts";
import { Texts } from "./Texts.ts";

export const CartLink = Html.component({
  name: "CartLink",
  props: Schema.Struct({ isCurrent: Schema.Boolean }),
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
      .class("cart md-interactive")
      .attrs({
        href: CustomerRoute.Cart.href(),
        "aria-current": h.props.isCurrent ? "page" : undefined,
        // A number alone says nothing to those who hear it.
        "aria-label": count.value === 0 ? texts.titles.Cart : texts.store.cart.holding(count),
        title: texts.titles.Cart,
      })
      .children(
        Ripple(h),
        Icon(h, "shopping_cart", { filled: h.props.isCurrent }),
        count.value > 0 && Badge(h, { value: count.text }),
      );
  },
});
