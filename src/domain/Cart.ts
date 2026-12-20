/** What someone is about to order. */
import { Array, Schema, Struct } from "effect";

import { Choices } from "./Choice.ts";
import { Cycle } from "./Cycle.ts";
import { AddonId, DomainId, ProductId } from "./Ids.ts";
import { expects, fitting } from "./Problem.ts";
import { PromotionCode } from "./Promotions.ts";
import { HostName, isInternational, likelyLanguage, Line, NameLanguage } from "./Text.ts";
import { DomainExtra, DomainKind } from "./Vocabulary.ts";

const isUnique = (items: ReadonlyArray<unknown>): boolean => new Set(items).size === items.length;

export const Nameservers = Schema.Array(HostName).check(
  Schema.isMaxLength(13),
  Schema.makeFilter(isUnique, expects("unique")),
);

export const CartProduct = Schema.Struct({
  productId: ProductId,
  cycle: Cycle,
  domain: Schema.NullOr(HostName),
  choices: Choices,
  addons: Schema.Array(AddonId).check(Schema.isMaxLength(50), Schema.makeFilter(isUnique, expects("unique"))),
});
export type CartProduct = typeof CartProduct.Type;

export const Years = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10 }));

/** Only a new name in other letters than a to z has a language for its registry. */
const hasLanguage = (kind: DomainKind, name: HostName): boolean => kind === "register" && isInternational(name);

export const CartDomain = Schema.Struct({
  name: HostName,
  kind: DomainKind,
  years: Years,
  /** Allows the transfer from another registrar. */
  authCode: Schema.NullOr(Line),
  extras: Schema.Array(DomainExtra).check(Schema.makeFilter(isUnique, expects("unique"))),
  nameservers: Nameservers,
  /**
   * The language of a new name in other letters than a to z, which some
   * registries want to know. Other names have none, and without it the
   * registrar is told none.
   */
  language: Schema.NullOr(NameLanguage),
}).check(
  fitting("language", "idn_language", ({ kind, language, name }) => language === null || hasLanguage(kind, name)),
);
export type CartDomain = typeof CartDomain.Type;

/** The language of a domain as it was chosen, or as it is likely, where it has one. */
export const languageFor = (kind: DomainKind, name: HostName, chosen: NameLanguage | null): NameLanguage | null =>
  hasLanguage(kind, name) ? (chosen ?? likelyLanguage(name)) : null;

/** A domain that its customer has here already and wants to pay for in advance. */
export const CartRenewal = Schema.Struct({ domainId: DomainId, years: Years });
export type CartRenewal = typeof CartRenewal.Type;

export const Cart = Schema.Struct({
  products: Schema.Array(CartProduct),
  domains: Schema.Array(CartDomain),
  renewals: Schema.Array(CartRenewal),
  promotion: Schema.NullOr(PromotionCode),
}).check(
  Schema.makeFilter(
    ({ products, domains, renewals }) => products.length + domains.length + renewals.length <= 50,
    expects("cart_small"),
  ),
  Schema.makeFilter(
    ({ products, domains, renewals }) => products.length + domains.length + renewals.length > 0,
    expects("cart_filled"),
  ),
  Schema.makeFilter(({ domains }) => isUnique(Array.map(domains, Struct.get("name"))), expects("unique")),
  Schema.makeFilter(({ renewals }) => isUnique(Array.map(renewals, Struct.get("domainId"))), expects("unique")),
);
export type Cart = typeof Cart.Type;
