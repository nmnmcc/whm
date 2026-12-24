/** The products on sale, as staff edit them. */
import { Schema, Struct } from "effect";

import { Price } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Recurring } from "./Cycle.ts";
import { OptionGroupId, ProductGroupId, ProductId, TemplateId, TraitId } from "./Ids.ts";
import { PanelName, PanelPlan } from "./Modules.ts";
import { Money } from "./Money.ts";
import { OnetimePrices, PaidCycle, Prices, RecurringPrices } from "./Prices.ts";
import { DaysAhead } from "./Renewals.ts";
import { SearchTexts } from "./SearchTexts.ts";
import { Line, OptionalLine, Slug } from "./Text.ts";
import { MaybeLine, TranslatedLine, TranslatedNotes } from "./Translated.ts";
import { PayType, ProductKind, ProductStatus, PublishedProductStatus, Quantities, Setup } from "./Vocabulary.ts";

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

export const pricesOf = Payment.match({
  Free: (): Prices => [],
  Onetime: ({ prices }): Prices => prices,
  Recurring: ({ prices }): Prices => prices,
});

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

const parts = {
  /** What has no place in the store is an add-on: it is sold with other products only. */
  place: Schema.NullOr(ComparedPlace),
  name: TranslatedLine,
  description: TranslatedNotes,
  kind: ProductKind,
  delivery: Delivery,
  /** Whether the service that it is for is suspended as well as long as the add-on is not paid. */
  suspendsParent: Schema.Boolean,
  payment: Payment,
  quantities: Quantities,
  setup: Setup,
  requireDomain: Schema.Boolean,
  taxable: Schema.Boolean,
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
};

const more = {
  /** What search engines show. It stays as it is if it is left out. */
  searchTexts: Schema.optionalKey(SearchTexts),
  /** How many are left; no limit without a number. Left out if it shall stay, for it changes with every order. */
  stock: Schema.optionalKey(Schema.NullOr(Stock)),
};

/** A product as it is to be. Whether it is for sale is said apart. */
export const ProductEdit = Schema.Struct({ ...parts, ...more });
export type ProductEdit = typeof ProductEdit.Type;

/** A new product. */
export const ProductInput = Schema.Struct({ ...ProductEdit.fields, status: ProductStatus });
export type ProductInput = typeof ProductInput.Type;

/**
 * Everything about a product that somebody has to publish before customers see it. What is not among it holds at once: how
 * many are left, and whether it is for sale.
 */
const published = { ...parts, searchTexts: SearchTexts };
export const ProductParts = Schema.Struct(published);
export const ProductPart = Schema.Literals(Struct.keys(published));
export type ProductPart = typeof ProductPart.Type;

/** Some of it, as it is to be. */
export const ProductChange = Schema.Struct(Struct.map(published, Schema.optionalKey));
export type ProductChange = typeof ProductChange.Type;

/** What staff want to change of a product and have not published. All of them share it. */
export const ProductDraft = Schema.Struct({
  /** What would change, as it would be. */
  parts: ProductChange,
  /** Who wanted each part so, the latest first. */
  changes: Schema.Array(
    Schema.Struct({
      part: ProductPart,
      /** Without a name it was somebody who is no administrator any more. */
      admin: Schema.NullOr(Schema.String),
      changedAt: Schema.DateTimeUtc,
    }),
  ),
});
export type ProductDraft = typeof ProductDraft.Type;

/** What of the draft holds from now on. */
export const ProductPublication = Schema.Struct({ parts: Schema.UniqueArray(ProductPart) });
export type ProductPublication = typeof ProductPublication.Type;

/** A product as it was from one day to the next. */
export const ProductVersion = Schema.Struct({
  number: Schema.Int,
  status: PublishedProductStatus,
  /** What is different from the version before. The first one has nothing here. */
  parts: Schema.Array(ProductPart),
  /** What it cost in the default currency for the shortest time that could be paid for, if it cost anything. */
  price: Schema.NullOr(Schema.Struct({ amount: Money, cycle: PaidCycle })),
  /** Who published it, unless that is no administrator any more or wsctl itself did. */
  admin: Schema.NullOr(Schema.String),
  publishedAt: Schema.DateTimeUtc,
});
export type ProductVersion = typeof ProductVersion.Type;

const StartedStatus = ProductStatus.pick(["draft", "listed"]);

const shelves = { Group: { id: ProductGroupId }, NewGroup: { name: TranslatedLine } } as const;

/** Where new products are sold: in a group of the store that is there, or in a new one at its end. */
export const Shelf = Schema.TaggedUnion(shelves);
export type Shelf = typeof Shelf.Type;

/** What it takes to begin with a product. All else is as with most of them, until staff change it. */
export const ProductStart = Schema.Struct({
  name: TranslatedLine,
  /** Where it is sold: in a group of the store that is there, in a new one at its end, or as an add-on with others. */
  place: Schema.TaggedUnion({ ...shelves, Addon: { parents: Schema.UniqueArray(ProductId) } }),
  kind: ProductKind,
  /** The account that it gets at a panel, on any server that has the panel. Without it, staff set up what is ordered. */
  plan: Schema.NullOr(PanelPlan),
  /** What it costs in the default currency. In every other one it costs as much by the exchange rate. */
  price: Price,
  cycle: PaidCycle,
  /** Whether it is for sale at once, or a draft that nobody but staff sees. */
  status: StartedStatus,
});
export type ProductStart = typeof ProductStart.Type;

/** The end of the sale of a product. Who has it keeps it, and goes on renewing it. */
export const Retirement = Schema.Struct({
  /** The first day on which nobody can order it any more. */
  on: CalendarDate,
  /** The product that its address in the store leads to from then on, as long as that one is sold. */
  replacementId: Schema.NullOr(ProductId),
});
export type Retirement = typeof Retirement.Type;

export const ProductView = Schema.Struct({
  ...published,
  id: ProductId,
  status: ProductStatus,
  /** When its sale ends, or has ended, if somebody said so. */
  retirement: Schema.NullOr(Retirement),
  stock: Schema.NullOr(Stock),
});
export type ProductView = typeof ProductView.Type;

/** What one product, or all of them, bring in within a month: what is agreed for the services that run and are paid for again. */
const brought = {
  services: Schema.Int,
  /** In the default currency, by the rates of now. */
  income: Money,
};

export const ProductIncomes = Schema.Struct({
  income: Money,
  /** Those that bring in nothing are not here. */
  products: Schema.Array(Schema.Struct({ id: ProductId, ...brought })),
});
export type ProductIncomes = typeof ProductIncomes.Type;

/** How a product sells. */
export const ProductSales = Schema.Struct({
  ...brought,
  /** Each price at which somebody has it, the most frequent first. */
  prices: Schema.Array(
    Schema.Struct({
      /** What a period costs, before the discount of whoever has it. */
      price: Money,
      cycle: Recurring,
      /** Whether that is what it costs in the store now. */
      isListed: Schema.Boolean,
      ...brought,
    }),
  ),
  /** How many services began in each of the last twelve months, this one among them. */
  months: Schema.Array(Schema.Struct({ month: CalendarDate, services: Schema.Int })),
});
export type ProductSales = typeof ProductSales.Type;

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
  setup: Setup,
  /** What it costs in the default currency. */
  prices: Prices,
  stock: Schema.NullOr(Schema.Int),
  status: ProductStatus,
  /** How many services of it run. */
  services: Schema.Int,
});
export type ProductEntry = typeof ProductEntry.Type;
