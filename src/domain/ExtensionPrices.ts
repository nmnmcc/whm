/** What extensions cost customers, beside what they cost the operator, and how the one is made from the other. */
import { Schema, Struct } from "effect";

import { Amount } from "./Amount.ts";
import { Years } from "./Cart.ts";
import { Kind, PriceRule, PriceSteps, Yearly } from "./Costs.ts";
import { ExtensionEdit, ExtensionView, SomeExtensions } from "./Extensions.ts";
import { CostChangeId } from "./Ids.ts";
import { RegistrarName } from "./Modules.ts";
import { Contained } from "./Tax.ts";
import { CurrencyCode, Extension, OptionalLine } from "./Text.ts";

const OptionalAmount = Schema.NullOr(Amount);

/** In which currency prices are told, and for how many years. Without them it is a year in the default currency. */
export const ExtensionLook = Schema.Struct({
  currency: Schema.optionalKey(CurrencyCode),
  years: Schema.optionalKey(Schema.FiniteFromString.pipe(Schema.decodeTo(Years))),
});
export type ExtensionLook = typeof ExtensionLook.Type;

const HadExtra = Schema.Struct({ price: OptionalAmount, domains: Schema.Int });

/** A line in the list of extensions. */
export const ExtensionEntry = Schema.Struct({
  extension: Extension,
  /** Nothing if staff register its domains. */
  registrar: Schema.NullOr(RegistrarName),
  isOnSale: ExtensionView.fields.isOnSale,
  ...Struct.pick(ExtensionEdit.fields, ["acceptanceRequired", "authCodeRequired", "categories", "label"]),
  /** What customers pay who are in no group. */
  prices: Yearly,
  /** What the same costs the operator by the rates of today. */
  costs: Yearly,
  /** What is left of each price without the taxes that it contains and without its cost. */
  margins: Yearly,
  /** When a registrar changed a cost the last time. */
  changedAt: Schema.NullOr(Schema.DateTimeUtc),
  /** How its prices are made from its costs. Nothing if they are set by hand. */
  rule: Schema.NullOr(PriceRule),
  /** How many domains customers have with it. */
  domains: Schema.Int,
  /** What a year of each extra costs customers who are in no group, and how many of the domains have it. */
  extras: Schema.Struct({ idProtection: HadExtra, records: HadExtra, forwards: HadExtra }),
});
export type ExtensionEntry = typeof ExtensionEntry.Type;

/** What is known about the costs of extensions. */
export const CostState = Schema.Struct({
  /** The registrars that tell what they ask. */
  registrars: Schema.Array(
    Schema.Struct({
      registrar: RegistrarName,
      /** When they were asked the last time and answered. */
      readAt: Schema.NullOr(Schema.DateTimeUtc),
      /** How many extensions they have that are not sold here. */
      unsold: Schema.Int,
      /** Currencies that they ask and that have no rate here. Costs in these are not known. */
      withoutRate: Schema.Array(CurrencyCode),
    }),
  ),
  /** The taxes that prices contain. Nothing if they come on top. */
  taxes: Schema.NullOr(Contained),
});
export type CostState = typeof CostState.Type;

/** What a registrar asks for an extension that is not sold here, in the default currency. */
export const UnsoldExtension = Schema.Struct({ extension: Extension, costs: Yearly });
export type UnsoldExtension = typeof UnsoldExtension.Type;

/** What is known about extensions that somebody thinks of taking up. */
export const ExtensionOffers = Schema.Struct({
  /** The rule that most extensions have. It makes the prices of those that begin without any. */
  rule: PriceRule,
  extensions: Schema.Array(
    Schema.Struct({
      extension: Extension,
      /** Whether it is here already. */
      isHere: Schema.Boolean,
      /** The registrars that say what they ask for it, in the default currency. */
      registrars: Schema.Array(Schema.Struct({ registrar: RegistrarName, costs: Yearly })),
    }),
  ),
});
export type ExtensionOffers = typeof ExtensionOffers.Type;

/** A cost that a registrar has changed. */
export const CostChange = Schema.Struct({
  id: CostChangeId,
  extension: Extension,
  /** Whether it is sold here, on sale or not. */
  isSold: Schema.Boolean,
  registrar: RegistrarName,
  kind: Kind,
  changedAt: Schema.DateTimeUtc,
  /** What it was and what it is since, in the default currency by the rates of today. Nothing if it was not offered. */
  before: OptionalAmount,
  after: OptionalAmount,
  /** What customers pay for the same now, what is left of that, and what the rule of the extension makes of the cost. */
  price: OptionalAmount,
  margin: OptionalAmount,
  byRule: OptionalAmount,
  domains: Schema.Int,
});
export type CostChange = typeof CostChange.Type;

export const CostChangeFilter = Schema.Struct({
  registrar: Schema.optionalKey(RegistrarName),
  search: Schema.optionalKey(OptionalLine),
  /** Without this, only extensions are listed that are sold here. */
  show: Schema.optionalKey(Schema.Literal("all")),
  before: Schema.optionalKey(CostChangeId),
});
export type CostChangeFilter = typeof CostChangeFilter.Type;

/** Extensions whose prices are made by a rule from now on. */
export const ExtensionPricing = Schema.Struct({
  extensions: SomeExtensions,
  /** Where those are registered that are not on sale yet. They are from then on. All others stay where they are. */
  registrar: Schema.NullOr(RegistrarName),
  rule: PriceRule,
});
export type ExtensionPricing = typeof ExtensionPricing.Type;

const OptionalSteps = Schema.NullOr(PriceSteps);
/** How the price of each thing comes about, or nothing where its cost is not known. */
const YearlySteps = Schema.Struct({
  register: OptionalSteps,
  transfer: OptionalSteps,
  renew: OptionalSteps,
  redemption: OptionalSteps,
});

/** What a rule would make of the prices of an extension. */
export const PriceProposal = Schema.Struct({
  extension: Extension,
  /** How each price comes about. Nothing if its cost is not known: then the price stays. */
  steps: YearlySteps,
  /** What a year costs customers now, and what it would cost them, in the default currency. */
  before: Yearly,
  after: Yearly,
  /** What is left of these. */
  marginsBefore: Yearly,
  marginsAfter: Yearly,
  /** What a year would cost in the other currencies. */
  others: Schema.Array(Schema.Struct({ currency: CurrencyCode, prices: Yearly })),
  domains: Schema.Int,
});
export type PriceProposal = typeof PriceProposal.Type;
