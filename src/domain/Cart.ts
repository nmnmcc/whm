/** What someone is about to order. */
import { Array, Schema, Struct } from "effect";

import { Choices } from "./Choice.ts";
import { Cycle } from "./Cycle.ts";
import { ProductId, ServiceId } from "./Ids.ts";
import { expects } from "./Problem.ts";
import { PromotionCode } from "./Promotions.ts";
import { HostName, Line } from "./Text.ts";
import { DomainKind } from "./Vocabulary.ts";

const isUnique = (items: ReadonlyArray<unknown>): boolean => new Set(items).size === items.length;

export const Nameservers = Schema.Array(HostName).check(
  Schema.isMaxLength(13),
  Schema.makeFilter(isUnique, expects("unique")),
);

export const Quantity = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }));

/** An add-on that is ordered together with the product that it is for. */
export const CartAddon = Schema.Struct({ productId: ProductId, quantity: Quantity });
export type CartAddon = typeof CartAddon.Type;

export const CartProduct = Schema.Struct({
  productId: ProductId,
  /** The service that it is for, if it is an add-on for one that there is already. It decides on the cycle and the domain. */
  parentId: Schema.NullOr(ServiceId),
  quantity: Quantity,
  cycle: Cycle,
  domain: Schema.NullOr(HostName),
  choices: Choices,
  addons: Schema.Array(CartAddon).check(
    Schema.isMaxLength(50),
    Schema.makeFilter((addons) => isUnique(Array.map(addons, Struct.get("productId"))), expects("unique")),
  ),
});
export type CartProduct = typeof CartProduct.Type;

export const Years = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10 }));

export const CartDomain = Schema.Struct({
  name: HostName,
  kind: DomainKind,
  years: Years,
  /** Allows the transfer from another registrar. */
  authCode: Schema.NullOr(Line),
  idProtection: Schema.Boolean,
  nameservers: Nameservers,
});
export type CartDomain = typeof CartDomain.Type;

export const Cart = Schema.Struct({
  products: Schema.Array(CartProduct),
  domains: Schema.Array(CartDomain),
  promotion: Schema.NullOr(PromotionCode),
}).check(
  Schema.makeFilter(({ products, domains }) => products.length + domains.length <= 50, expects("cart_small")),
  Schema.makeFilter(({ products, domains }) => products.length + domains.length > 0, expects("cart_filled")),
  Schema.makeFilter(({ domains }) => isUnique(Array.map(domains, Struct.get("name"))), expects("unique")),
);
export type Cart = typeof Cart.Type;
