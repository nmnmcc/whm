/** What someone is about to order. */
import { Array, Predicate, Schema, Struct } from "effect";

import { Choices } from "./Choice.ts";
import { Cycle } from "./Cycle.ts";
import { AddonId, ProductId } from "./Ids.ts";
import { Registrant } from "./Registrant.ts";
import { HostName, Line } from "./Text.ts";
import { DomainKind } from "./Vocabulary.ts";

const isUnique = (items: ReadonlyArray<unknown>): boolean => new Set(items).size === items.length;

export const Nameservers = Schema.Array(HostName).check(
  Schema.isMaxLength(13),
  Schema.makeFilter(isUnique, { expected: "each name server once" }),
);

export const CartProduct = Schema.Struct({
  productId: ProductId,
  cycle: Cycle,
  domain: Schema.NullOr(HostName),
  choices: Choices,
  addons: Schema.Array(AddonId).check(
    Schema.isMaxLength(50),
    Schema.makeFilter(isUnique, { expected: "each add-on once" }),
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
  /** For whom the domains are registered. */
  registrant: Schema.NullOr(Registrant),
  promotion: Schema.NullOr(Line),
}).check(
  Schema.makeFilter(({ products, domains }) => products.length + domains.length <= 50, {
    expected: "at most 50 items",
  }),
  Schema.makeFilter(({ products, domains }) => products.length + domains.length > 0, {
    expected: "something to order",
  }),
  Schema.makeFilter(({ domains, registrant }) => domains.length === 0 || Predicate.isNotNull(registrant), {
    expected: "someone to register the domains for",
  }),
  Schema.makeFilter(({ domains }) => isUnique(Array.map(domains, Struct.get("name"))), {
    expected: "each domain once",
  }),
);
export type Cart = typeof Cart.Type;
