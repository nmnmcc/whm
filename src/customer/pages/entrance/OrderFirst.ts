/** Where an account comes with an order only, the order has to be there first. */
import { Option, Result, Schema } from "effect";
import type { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Registration } from "#domain/Accounts";
import type { CustomerVisit } from "#domain/Site";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import type { Contents } from "../../Basket.ts";
import { CustomerRoute } from "../../routes.ts";
import { cartOf } from "../store/Quoted.ts";

/** What goes along with a new account besides what its owner fills in. */
export const Intent = Schema.Struct({ cart: Registration.to.fields.cart });

/** The same for a visitor, or nothing if the order is missing. Until the basket was read, nobody knows whether it is. */
export const intentOf = (
  { site }: CustomerVisit,
  { contents, isRead }: { readonly contents: Contents; readonly isRead: boolean },
): typeof Intent.Type | null => {
  if (site.registration !== "order") return {};
  const cart = Option.getOrUndefined(Result.getSuccess(cartOf(contents)));
  return cart === undefined ? (isRead ? null : {}) : { cart };
};

export const OrderFirst = <M>(h: Html.H<M>, { entrance, titles }: CustomerTexts) =>
  h.div
    .class("stack")
    .children(
      h.p(entrance.register.withOrder),
      LinkButton(h, { label: titles.Store, href: CustomerRoute.Store.href() }),
    );
