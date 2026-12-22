/** What stands where a cart would, and the ways to fill it. */
import { LinkButton } from "@nmnmcc/material/Button";
import type { Html } from "effect/ui/html";

import { CustomerRoute } from "../../routes.ts";
import type { StoreTexts } from "./Shelf.ts";

export const Empty = <M>(h: Html.H<M>, { cart: own }: StoreTexts) =>
  h.div.class("empty stack").children(
    h.p(own.empty),
    h.div.class("row").children(
      LinkButton(h, {
        label: own.toDomains,
        icon: "search",
        color: "tonal",
        href: CustomerRoute.DomainSearch.href(),
      }),
      LinkButton(h, { label: own.toStore, icon: "storefront", color: "tonal", href: CustomerRoute.Store.href() }),
    ),
  );
