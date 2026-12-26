/** What someone is about to order. */
import { Array, Schema, Struct } from "effect";

import { Choices } from "./Choice.ts";
import { Answers } from "./CustomFields.ts";
import { Cycle } from "./Cycle.ts";
import { mostListed } from "./DomainList.ts";
import { DomainId, ProductId, ServiceId, StockWaitId } from "./Ids.ts";
import { NewPassword } from "./Password.ts";
import { expects, fitting } from "./Problem.ts";
import { PromotionCode } from "./Promotions.ts";
import { HostName, isInternational, likelyLanguage, Line, NameLanguage } from "./Text.ts";
import { DomainExtra, DomainKind } from "./Vocabulary.ts";

const isUnique = (items: ReadonlyArray<unknown>): boolean => new Set(items).size === items.length;

export const Nameservers = Schema.Array(HostName).check(
  Schema.isMaxLength(13),
  Schema.makeFilter(isUnique, expects("unique")),
);

export const Quantity = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }));

/** An add-on that is ordered together with the product that it is for. */
export const CartAddon = Schema.Struct({ productId: ProductId, quantity: Quantity });
export type CartAddon = typeof CartAddon.Type;

/** The add-ons that are ordered with a product, each once. */
export const extrasOf = <S extends Schema.Top & { readonly Type: CartAddon }>(addon: S) =>
  Schema.Array(addon).check(
    Schema.isMaxLength(50),
    Schema.makeFilter((addons) => isUnique(Array.map(addons, ({ productId }) => productId)), expects("unique")),
  );

export const CartProduct = Schema.Struct({
  productId: ProductId,
  /** The service that it is for, if it is an add-on for one that there is already. It decides on the cycle and the domain. */
  parentId: Schema.NullOr(ServiceId),
  quantity: Quantity,
  cycle: Cycle,
  domain: Schema.NullOr(HostName),
  choices: Choices,
  addons: extrasOf(CartAddon),
  /** The answers to the custom fields of the product. */
  answers: Schema.optionalKey(Answers),
  /** The password for the root user of a server. Without one, wsctl chooses it. */
  rootPassword: Schema.optionalKey(NewPassword),
  /** What was kept of it for whoever waited while it was sold out, by the ID in the link of the mail about that. */
  waitId: Schema.optionalKey(StockWaitId),
});
export type CartProduct = typeof CartProduct.Type;

/** What of an ordered product is only said when the order is placed, so that no browser keeps a password in a cart. */
export const saidLast = ["answers", "rootPassword"] as const;

export const Years = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10 }));

/** Only a new name in other letters than a to z has a language for its registry. */
const hasLanguage = (kind: DomainKind, name: HostName): boolean => kind === "register" && isInternational(name);

/** The rule for the language of a domain, whoever writes it down. */
const languageFits = fitting(
  "language",
  "idn_language",
  ({
    kind,
    language,
    name,
  }: {
    readonly kind: DomainKind;
    readonly language: string | null;
    readonly name: HostName;
  }) => language === null || hasLanguage(kind, name),
);

/** A domain as the browser keeps it until it is ordered. */
export const KeptDomain = Schema.Struct({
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
}).check(languageFits);
export type KeptDomain = typeof KeptDomain.Type;

export const CartDomain = Schema.Struct({
  ...KeptDomain.fields,
  /** What the registry of the extension asks. It is only said when the order is placed, as it tells who someone is. */
  answers: Schema.optionalKey(Answers),
}).check(languageFits);
export type CartDomain = typeof CartDomain.Type;

/** The language of a domain as it was chosen, or as it is likely, where it has one. */
export const languageFor = (kind: DomainKind, name: HostName, chosen: NameLanguage | null): NameLanguage | null =>
  hasLanguage(kind, name) ? (chosen ?? likelyLanguage(name)) : null;

/** A domain that its customer has here already and wants to pay for in advance. */
export const CartRenewal = Schema.Struct({ domainId: DomainId, years: Years });
export type CartRenewal = typeof CartRenewal.Type;

interface Contents {
  readonly products: ReadonlyArray<unknown>;
  readonly domains: ReadonlyArray<Pick<CartDomain, "name">>;
  readonly renewals?: ReadonlyArray<Pick<CartRenewal, "domainId">>;
  readonly renewedServices?: ReadonlyArray<ServiceId>;
}

/** How many other things there are than new domains, of which somebody may order a whole list. */
const othersIn = ({ products, renewals = [], renewedServices = [] }: Contents) =>
  products.length + renewals.length + renewedServices.length;

/** What is ordered at once is something, not too much, and nothing twice. */
export const isOrderable = [
  Schema.makeFilter(
    (cart: Contents) => cart.domains.length <= mostListed && othersIn(cart) <= 50,
    expects("cart_small"),
  ),
  Schema.makeFilter((cart: Contents) => cart.domains.length + othersIn(cart) > 0, expects("cart_filled")),
  Schema.makeFilter(
    ({ domains, renewals = [], renewedServices = [] }: Contents) =>
      isUnique(Array.map(domains, Struct.get("name"))) &&
      isUnique(Array.map(renewals, Struct.get("domainId"))) &&
      isUnique(renewedServices),
    expects("unique"),
  ),
] as const;

export const Cart = Schema.Struct({
  products: Schema.Array(CartProduct),
  domains: Schema.Array(CartDomain),
  /** Domains of the customer that shall be paid for in advance. */
  renewals: Schema.Array(CartRenewal),
  /** Services of the customer that shall be paid for one period more. */
  renewedServices: Schema.Array(ServiceId),
  promotion: Schema.NullOr(PromotionCode),
}).check(...isOrderable);
export type Cart = typeof Cart.Type;
