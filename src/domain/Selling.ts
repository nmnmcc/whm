/** What staff sell to a customer: an order that they place, at the prices of the catalogue or at others. */
import { Schema } from "effect";

import { Whereabouts } from "./Address.ts";
import { Price } from "./Amount.ts";
import { CartAddon, CartDomain, CartProduct, extrasOf, isOrderable } from "./Cart.ts";
import { Cycle } from "./Cycle.ts";
import { Agreed } from "./Discount.ts";
import { GatewayName } from "./Modules.ts";
import { Currency, Money } from "./Money.ts";
import { PromotionCode, PromotionInput } from "./Promotions.ts";
import { InvoiceName, OrderName, ProductName } from "./Reference.ts";
import { Registrant } from "./Registrant.ts";
import { RegistryField } from "./RegistryFields.ts";
import { StoreExtension } from "./Store.ts";
import { Notes } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { ServiceOption } from "./Upgrades.ts";
import { PayType, Quantities } from "./Vocabulary.ts";

/**
 * What one of a product costs in place of the catalogue's price, with its
 * options and before the discount of the customer's group. With it a product
 * can be sold in a cycle that it has no price for.
 */
export const OwnFees = Schema.Struct({ price: Price, setup: Price });
export type OwnFees = typeof OwnFees.Type;

const fees = Schema.NullOr(OwnFees);

export const SoldProduct = Schema.Struct({
  ...CartProduct.fields,
  fees,
  addons: extrasOf(Schema.Struct({ ...CartAddon.fields, fees })),
});
export type SoldProduct = typeof SoldProduct.Type;

/** What a domain costs in place of the catalogue's price, before the discount of the customer's group. */
export const OwnDomainFees = Schema.Struct({
  first: Price,
  /** What each renewal costs. */
  renewal: Agreed,
});
export type OwnDomainFees = typeof OwnDomainFees.Type;

export const SoldDomain = Schema.Struct({ ...CartDomain.fields, fees: Schema.NullOr(OwnDomainFees) });
export type SoldDomain = typeof SoldDomain.Type;

const { discount, recurring, renewals } = PromotionInput.fields;

/** What is taken off an order: what a code says, or something that was agreed for this order alone. */
export const Reduction = Schema.TaggedUnion({
  Code: { code: PromotionCode },
  Own: { discount, recurring, renewals },
});
export type Reduction = typeof Reduction.Type;

export const SoldCart = Schema.Struct({
  products: Schema.Array(SoldProduct),
  domains: Schema.Array(SoldDomain),
  reduction: Schema.NullOr(Reduction),
}).check(...isOrderable);
export type SoldCart = typeof SoldCart.Type;

/**
 * What becomes of the invoice: the customer gets a mail about it or not.
 * Without one, what is ordered counts as paid until its first renewal.
 */
export const Invoicing = Schema.Literals(["sent", "silent", "none"]);
export type Invoicing = typeof Invoicing.Type;

export const Sale = Schema.Struct({
  cart: SoldCart,
  /** For whom the domains are registered. */
  registrant: Schema.NullOr(Registrant),
  /** How the customer wants to pay. */
  gateway: Schema.NullOr(GatewayName),
  notes: Notes,
  /** Whether the order is accepted at once. */
  isAccepted: Schema.Boolean,
  /** Whether the customer gets the mail that confirms the order. */
  isConfirmed: Schema.Boolean,
  invoicing: Invoicing,
});
export type Sale = typeof Sale.Type;

/** What came of a sale. */
export const Sold = Schema.Struct({ ...OrderName.fields, invoice: Schema.NullOr(InvoiceName) });
export type Sold = typeof Sold.Type;

/** A product as staff can sell it, hidden ones and add-ons included. */
export const SellableProduct = Schema.Struct({
  ...ProductName.fields,
  /** Its section of the store. Add-ons are in none. */
  group: Schema.NullOr(TranslatedLine),
  isHidden: Schema.Boolean,
  payType: PayType,
  quantities: Quantities,
  /** Whether it is only ordered for a domain, a host name or a temporary address. */
  needsName: Schema.Boolean,
  /** The cycles that it has a price for, with what the customer pays for it. */
  offers: Schema.Array(Schema.Struct({ cycle: Cycle, price: Money, setup: Money })),
});
export type SellableProduct = typeof SellableProduct.Type;

/** What staff can sell to a customer, and what is known about whoever a domain would be registered for. */
export const Assortment = Schema.Struct({
  currency: Currency,
  products: Schema.Array(SellableProduct),
  /** With what the registry of each asks when a name is ordered. */
  extensions: Schema.Array(Schema.Struct({ ...StoreExtension.fields, fields: Schema.Array(RegistryField) })),
  contact: Schema.Struct({
    name: Schema.String,
    company: Schema.String,
    email: Schema.String,
    phone: Schema.String,
    address: Schema.NullOr(Whereabouts),
  }),
});
export type Assortment = typeof Assortment.Type;

/** What can be chosen with a product in one of its cycles. */
export const Choosable = Schema.Struct({
  options: Schema.Array(ServiceOption),
  addons: Schema.Array(
    Schema.Struct({
      ...ProductName.fields,
      quantities: Quantities,
      /** Nothing if it has no price for that cycle. */
      price: Schema.NullOr(Money),
    }),
  ),
});
export type Choosable = typeof Choosable.Type;
