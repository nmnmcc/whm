/** The products on sale, as staff edit them. */
import { Schema } from "effect";

import { Price } from "./Amount.ts";
import { OptionGroupId, ProductGroupId, ProductId, TemplateId, TraitId } from "./Ids.ts";
import { PanelName, PanelPlan } from "./Modules.ts";
import { OnetimePrices, PaidCycle, RecurringPrices } from "./Prices.ts";
import { DaysAhead } from "./Renewals.ts";
import { SearchTexts } from "./SearchTexts.ts";
import { Line, OptionalLine, Slug } from "./Text.ts";
import { MaybeLine, TranslatedLine, TranslatedNotes } from "./Translated.ts";
import { PayType, ProductKind, Quantities, Setup } from "./Vocabulary.ts";

/** How a product is paid for, with the prices that fit. */
export const Payment = Schema.TaggedUnion({
  Free: {},
  Onetime: { prices: OnetimePrices },
  Recurring: {
    prices: RecurringPrices,
    /** The day of the month on which everyone is billed, if it is the same one. */
    billingDay: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 31 }))),
    /** If the first period has fewer days than this, the next one is charged with it. */
    chargeNextDays: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 31 })),
    /** After how many periods it is paid for in full; without a number never. */
    periods: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1200 }))),
    /** How early customers can renew it, if not as early as the settings say. */
    renewAhead: Schema.NullOr(DaysAhead),
  },
});
export type Payment = typeof Payment.Type;

export const Stock = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000_000 }));

/** Where a product stands in the store. */
export const Place = Schema.Struct({ groupId: ProductGroupId, slug: Slug });
export type Place = typeof Place.Type;

/** The same, with what the product has there of everything that the section compares its products by. */
const ComparedPlace = Schema.Struct({
  ...Place.fields,
  /** How much it has of a trait, such as "10 GB". Without a text it simply has it, and what is missing it has not. */
  traits: Schema.Record(TraitId, MaybeLine),
});

/** A setting of the account of a service, which an add-on for it changes. */
export const Feature = Schema.Struct({
  /** The name of the setting at the panel. */
  key: Line,
  /** What it is set to. If it is empty, that is how many there are of the add-on. */
  value: OptionalLine,
});
export type Feature = typeof Feature.Type;

/** What is set up of a product, and where. */
export const Delivery = Schema.TaggedUnion({
  /** There is nothing to set up, or staff do it. */
  Staff: {},
  /** An account of its own at a panel, on a server of the group, or on any if the group is empty. */
  Account: { plan: PanelPlan, serverGroup: OptionalLine },
  /** A change of the account that the service has that it is for. Only an add-on is set up like this. */
  Feature: { feature: Feature },
});
export type Delivery = typeof Delivery.Type;

export const ProductInput = Schema.Struct({
  /** What has no place in the store is an add-on: it is sold with other products only. */
  place: Schema.NullOr(ComparedPlace),
  name: TranslatedLine,
  description: TranslatedNotes,
  /** What search engines show. It stays as it is if it is left out. */
  searchTexts: Schema.optionalKey(SearchTexts),
  kind: ProductKind,
  delivery: Delivery,
  /** Whether the service that it is for is suspended as well as long as the add-on is not paid. */
  suspendsParent: Schema.Boolean,
  payment: Payment,
  quantities: Quantities,
  setup: Setup,
  requireDomain: Schema.Boolean,
  /** How many are left; no limit without a number. Left out if it shall stay, for it changes with every order. */
  stock: Schema.optionalKey(Schema.NullOr(Stock)),
  taxable: Schema.Boolean,
  /** Whether only those find it who know its address. A hidden add-on is given by staff alone. */
  hidden: Schema.Boolean,
  /** Whether nobody can order it any more. Who has it keeps it. */
  retired: Schema.Boolean,
  /** What welcomes the customer to it, if not the usual message. */
  welcomeTemplateId: Schema.NullOr(TemplateId),
  /** After how many days it ends by itself; without a number never. */
  termDays: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3650 }))),
  /** What the customer reads when it has ended, if not the usual message. */
  farewellTemplateId: Schema.NullOr(TemplateId),
  /** The products that a service can be changed to. */
  upgrades: Schema.UniqueArray(ProductId),
  /** The products that can be had with it, and those with which it can be had. */
  addons: Schema.UniqueArray(ProductId),
  parents: Schema.UniqueArray(ProductId),
  optionGroups: Schema.UniqueArray(OptionGroupId),
});
export type ProductInput = typeof ProductInput.Type;

/** What it takes to sell something. All else is as with most products, until staff change it. */
export const ProductStart = Schema.Struct({
  name: TranslatedLine,
  /** The group of the store that it stands in: one that is there, or a new one at the end of the store. */
  group: Schema.TaggedUnion({ Existing: { id: ProductGroupId }, New: { name: TranslatedLine } }),
  kind: ProductKind,
  /** The account that it gets at a panel, on any server that has the panel. Without it, staff set up what is ordered. */
  plan: Schema.NullOr(PanelPlan),
  /** What it costs in the default currency. In every other one it costs as much by the exchange rate. */
  price: Price,
  cycle: PaidCycle,
});
export type ProductStart = typeof ProductStart.Type;

export const ProductView = Schema.Struct({
  ...ProductInput.fields,
  id: ProductId,
  searchTexts: SearchTexts,
  stock: Schema.NullOr(Stock),
});
export type ProductView = typeof ProductView.Type;

/** A line in the list of products. */
export const ProductEntry = Schema.Struct({
  id: ProductId,
  place: Schema.NullOr(Place),
  name: TranslatedLine,
  kind: ProductKind,
  module: Schema.NullOr(PanelName),
  /** Whether it changes the account of the service that it is for, instead of having one. */
  isFeature: Schema.Boolean,
  payType: PayType,
  stock: Schema.NullOr(Schema.Int),
  hidden: Schema.Boolean,
  retired: Schema.Boolean,
  /** How many services of it run. */
  services: Schema.Int,
});
export type ProductEntry = typeof ProductEntry.Type;
