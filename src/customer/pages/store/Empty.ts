/** What stands where a cart would, and the ways to fill it. */
import type { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";

import { CustomerRoute } from "../../routes.ts";
import type { StoreTexts } from "./Shelf.ts";

export const Empty = <M>(h: Html.H<M>, { cart: own }: StoreTexts) =>
  h.div.class("empty stack").children(
    h.p(own.empty),
    h.div.class("row").children(
      LinkButton(h, {
        label: own.toDomains,
        icon: "search",
        href: CustomerRoute.DomainSearch.href(),
      }),
      LinkButton(h, { label: own.toStore, icon: "cart", href: CustomerRoute.Store.href() }),
    ),
  );
