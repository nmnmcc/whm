/** What stands where a cart would, and the way to fill it. */
import type { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";

import { CustomerRoute } from "../../routes.ts";
import type { StoreTexts } from "./Shelf.ts";

export const Empty = <M>(h: Html.H<M>, { cart: own, order }: StoreTexts) =>
  h.section
    .class("stack")
    .children(h.h2(own.empty), h.div(LinkButton(h, { label: order, look: "main", href: CustomerRoute.Store.href() })));
