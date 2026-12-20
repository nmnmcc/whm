/** The domain extensions on sale, as staff edit them. */
import { Array, Schema } from "effect";

import { Price } from "./Amount.ts";
import { Years } from "./Cart.ts";
import { CustomerGroupId } from "./Ids.ts";
import { RegistrarName } from "./Modules.ts";
import { expects } from "./Problem.ts";
import { CurrencyCode, Extension } from "./Text.ts";

const fees = { register: Schema.NullOr(Price), transfer: Schema.NullOr(Price), renew: Schema.NullOr(Price) };

/** What a domain costs for a number of years. What has no price is not offered. */
export const DomainPrices = Schema.Struct({ years: Years, ...fees });
export type DomainPrices = typeof DomainPrices.Type;

/** What is changed of an extension that is on sale. */
export const ExtensionEdit = Schema.Struct({
  /** The registrar that its domains are registered at; staff register them if there is none. */
  registrar: Schema.NullOr(RegistrarName),
  /** Whether a transfer needs a code from the registrar before. */
  authCodeRequired: Schema.Boolean,
  /** Whether the registrar can hide who the registrant is. */
  idProtection: Schema.Boolean,
  /** How long an expired domain can still be renewed. */
  graceDays: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 365 })),
  /** A group can have prices of its own. Where it has none, it pays those for everyone. */
  prices: Schema.Array(
    Schema.Struct({ currency: CurrencyCode, groupId: Schema.NullOr(CustomerGroupId), ...DomainPrices.fields }),
  ).check(
    Schema.isMaxLength(5000),
    Schema.makeFilter(
      (prices) =>
        new Set(Array.map(prices, ({ currency, groupId, years }) => `${currency} ${years} ${groupId}`)).size ===
        prices.length,
      expects("unique"),
    ),
  ),
});
export type ExtensionEdit = typeof ExtensionEdit.Type;

export const ExtensionInput = Schema.Struct({ extension: Extension, ...ExtensionEdit.fields });
export type ExtensionInput = typeof ExtensionInput.Type;

/** A line in the list of extensions. */
export const ExtensionEntry = Schema.Struct({
  extension: Extension,
  registrar: Schema.NullOr(RegistrarName),
  /** What a year costs in the default currency. */
  ...fees,
});
export type ExtensionEntry = typeof ExtensionEntry.Type;
