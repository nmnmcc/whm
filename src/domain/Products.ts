/** The products on sale, as staff edit them. */
import { Schema } from "effect";

import { AddonId, OptionGroupId, ProductGroupId, ProductId, TemplateId } from "./Ids.ts";
import { PanelName, PanelPlan } from "./Modules.ts";
import { OnetimePrices, RecurringPrices } from "./Prices.ts";
import { SearchTexts } from "./SearchTexts.ts";
import { OptionalLine, Slug } from "./Text.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";
import { PayType, ProductKind, Setup } from "./Vocabulary.ts";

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
  },
});
export type Payment = typeof Payment.Type;

export const Stock = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000_000 }));

export const ProductInput = Schema.Struct({
  groupId: ProductGroupId,
  name: TranslatedLine,
  slug: Slug,
  description: TranslatedNotes,
  /** What search engines show. It stays as it is if it is left out. */
  searchTexts: Schema.optionalKey(SearchTexts),
  kind: ProductKind,
  /** What sets it up. Without one there is nothing to set up, or staff do it. */
  plan: Schema.NullOr(PanelPlan),
  /** The group of servers it is set up on; empty for any. */
  serverGroup: OptionalLine,
  payment: Payment,
  setup: Setup,
  requireDomain: Schema.Boolean,
  /** How many are left; no limit without a number. Left out if it shall stay, for it changes with every order. */
  stock: Schema.optionalKey(Schema.NullOr(Stock)),
  taxable: Schema.Boolean,
  /** Whether only those find it who know its address. */
  hidden: Schema.Boolean,
  /** Whether nobody can order it any more. Who has it keeps it. */
  retired: Schema.Boolean,
  /** What welcomes the customer to it, if not the usual message. */
  welcomeTemplateId: Schema.NullOr(TemplateId),
  /** The products that a service can be changed to. */
  upgrades: Schema.UniqueArray(ProductId),
  addons: Schema.UniqueArray(AddonId),
  optionGroups: Schema.UniqueArray(OptionGroupId),
});
export type ProductInput = typeof ProductInput.Type;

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
  groupId: ProductGroupId,
  name: TranslatedLine,
  slug: Slug,
  kind: ProductKind,
  module: Schema.NullOr(PanelName),
  payType: PayType,
  stock: Schema.NullOr(Schema.Int),
  hidden: Schema.Boolean,
  retired: Schema.Boolean,
  /** How many services of it run. */
  services: Schema.Int,
});
export type ProductEntry = typeof ProductEntry.Type;
