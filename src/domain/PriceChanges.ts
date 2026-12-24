/** New prices, for the store or for what customers have already: planned for a day, told before, and taken back until then. */
import { Schema } from "effect";

import * as Amount from "./Amount.ts";
import * as CalendarDate from "./CalendarDate.ts";
import { MailState } from "./Campaigns.ts";
import { Years } from "./Cart.ts";
import { Recurring } from "./Cycle.ts";
import { agree, type Agreed } from "./Discount.ts";
import { PriceChangeId, ProductId, RepricedItemId } from "./Ids.ts";
import { Currency, Money } from "./Money.ts";
import * as Rate from "./Rate.ts";
import { CustomerName, DomainName, ProductName, ServiceName } from "./Reference.ts";
import { CurrencyCode, Extension } from "./Text.ts";
import { TranslatedNotes } from "./Translated.ts";
import { BilledServiceStatus, OpenDomainStatus, ServiceStatus } from "./Vocabulary.ts";

/** A service that is billed, or will be once it is set up. */
export const PricedServiceStatus = ServiceStatus.pick(["pending", ...BilledServiceStatus.literals]);

/** What gets another price. A list that is empty leaves nothing out. */
export const Repriced = Schema.TaggedUnion({
  Services: {
    products: Schema.Array(ProductId),
    cycles: Schema.Array(Recurring),
    statuses: Schema.Array(PricedServiceStatus),
  },
  Domains: {
    extensions: Schema.Array(Extension),
    years: Schema.Array(Years),
    statuses: Schema.Array(OpenDomainStatus),
  },
});
export type Repriced = typeof Repriced.Type;

/** What each period costs from then on. */
export const NewPrice = Schema.TaggedUnion({
  Exactly: { amount: Amount.Price },
  Raised: { amount: Amount.Price },
  RaisedByShare: { rate: Rate.Rate },
  Lowered: { amount: Amount.Price },
  LoweredByShare: { rate: Rate.Share },
});
export type NewPrice = typeof NewPrice.Type;

/** Who pays the new price of a product: those who order it, those who have it, or both. */
export const PriceReach = Schema.Literals(["everybody", "orders", "services"]);
export type PriceReach = typeof PriceReach.Type;

export const PriceChange = Schema.TaggedUnion({
  /** The prices that were agreed for what customers have. The store stays as it is. */
  Held: {
    of: Repriced,
    /** The currency in which the customers pay. */
    currency: CurrencyCode,
    /** Only what costs this now. Otherwise everything that costs something, as what is free is meant to be free. */
    present: Schema.NullOr(Amount.Price),
    price: NewPrice,
  },
  /**
   * What a product costs in the store. A service becomes as much dearer or cheaper as its product does, so that it
   * still pays for its options.
   */
  Product: {
    productId: ProductId,
    prices: Schema.NonEmptyArray(Schema.Struct({ currency: CurrencyCode, cycle: Recurring, price: Amount.Price })),
    reach: PriceReach,
  },
});
export type PriceChange = typeof PriceChange.Type;

/**
 * A price after a change. Nothing costs less than nothing.
 *
 * **Example** (Five percent more, and five dollars less)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { Amount } from "#domain/Amount";
 * import { agree } from "#domain/Discount";
 * import { NewPrice, changed } from "#domain/PriceChanges";
 * import { Rate } from "#domain/Rate";
 *
 * const now = agree(Amount.make(499));
 *
 * deepStrictEqual(changed(NewPrice.cases.RaisedByShare.make({ rate: Rate.make(5_000) }), now), 524);
 * deepStrictEqual(changed(NewPrice.cases.Lowered.make({ amount: Amount.make(500) }), now), 0);
 * ```
 */
export const changed = (price: NewPrice, now: Agreed): Agreed => {
  const old = Amount.Amount.make(now);
  const amount = NewPrice.match(price, {
    Exactly: ({ amount: exact }) => exact,
    Raised: ({ amount: more }) => Amount.sum(old, more),
    RaisedByShare: ({ rate }) => Amount.sum(old, Rate.of(old, rate)),
    Lowered: ({ amount: less }) => Amount.subtract(old, less),
    LoweredByShare: ({ rate }) => Amount.subtract(old, Rate.of(old, rate)),
  });
  return agree(Amount.max(Amount.zero, amount));
};

/** Why something that is asked about keeps its price. */
export const Unmoved = Schema.Literals([
  /** It is paid for another time than those that are asked about. */
  "term",
  "currency",
  /** It costs something else than what is asked about, or nothing. */
  "price",
  /** It costs something else than in the store. */
  "unlisted",
  /** A promotion makes it cheaper. */
  "promoted",
  /** The registry says what the name costs. */
  "premium",
  /** Another change is planned for it. */
  "planned",
  /** It ends before the new price counts. */
  "ending",
]);
export type Unmoved = typeof Unmoved.Type;

/** A change, and from when on it counts. */
export const PriceChangeTerms = Schema.Struct({
  change: PriceChange,
  /** The new price is paid for every period that begins on this day or later. */
  day: CalendarDate.CalendarDate,
  /** Whether what costs something else than in the store keeps its price. */
  sparesUnlisted: Schema.Boolean,
  /** Whether what a promotion makes cheaper keeps its price. Otherwise the promotion ends with it. */
  sparesPromoted: Schema.Boolean,
});
export type PriceChangeTerms = typeof PriceChangeTerms.Type;

/** What something brings in by the month before and after a change, in the default currency and without discounts. */
const Worth = { now: Money, next: Money };

/** How many pay the same price for the same time, and what becomes of that. */
export const PriceStep = Schema.Struct({
  /** For how many months it is paid at once. */
  months: Schema.Int,
  now: Money,
  next: Money,
  count: Schema.Int,
  /** What they bring in by the month. */
  monthly: Schema.Struct(Worth),
});
export type PriceStep = typeof PriceStep.Type;

/** A service or a domain with its price before and after a change. */
export const RepricedItem = Schema.Struct({
  customer: CustomerName,
  what: Schema.TaggedUnion({ Service: { service: ServiceName }, Domain: { domain: DomainName } }),
  months: Schema.Int,
  now: Money,
  next: Money,
  /** The first day of the first period that costs the new price. */
  firstOn: CalendarDate.CalendarDate,
});
export type RepricedItem = typeof RepricedItem.Type;

/** What a change would do. */
export const PriceChangePreview = Schema.Struct({
  /** How many services or domains get another price, and how many customers have them. */
  count: Schema.Int,
  customers: Schema.Int,
  monthly: Schema.Struct(Worth),
  /** The first and the last day on which something is renewed at the new price for the first time. */
  begins: Schema.NullOr(Schema.Struct({ first: CalendarDate.CalendarDate, last: CalendarDate.CalendarDate })),
  /** The prices of now with what they become, the most frequent first. */
  prices: Schema.Array(PriceStep),
  /** What keeps its price, by the reason. */
  unmoved: Schema.Array(Schema.Struct({ reason: Unmoved, count: Schema.Int })),
  /** Some of what gets another price, that which gets it first before the others. */
  items: Schema.Array(RepricedItem),
});
export type PriceChangePreview = typeof PriceChangePreview.Type;

/** The mail that tells customers of a change. */
export const PriceNotice = Schema.Struct({
  /** The day on which it goes out, at once if that is today. */
  on: CalendarDate.CalendarDate,
  /** Why, in the words of the operator. The mail says it. */
  reason: TranslatedNotes,
});
export type PriceNotice = typeof PriceNotice.Type;

/** The first day from which on a change can count. Who is told of it has some days to think about it. */
export const earliestOf = (
  { today, days }: { readonly today: CalendarDate.CalendarDate; readonly days: number },
  notice: Pick<PriceNotice, "on"> | null,
): CalendarDate.CalendarDate =>
  notice === null ? today : CalendarDate.addDays(CalendarDate.max(today, notice.on), days);

export const PriceChangeOrder = Schema.Struct({
  ...PriceChangeTerms.fields,
  /** Without one, nobody is told. */
  notice: Schema.NullOr(PriceNotice),
  /** For how many services or domains it is. Nothing is planned if that is another number than somebody has seen. */
  count: Schema.Int,
});
export type PriceChangeOrder = typeof PriceChangeOrder.Type;

export const PriceChangeState = Schema.Literals([
  /** It has not begun, and can be withdrawn. */
  "planned",
  /** Some pay the new price already, and others will when they renew. */
  "running",
  "done",
  "withdrawn",
]);
export type PriceChangeState = typeof PriceChangeState.Type;

/** A change of prices as the list has it. */
export const PriceChangeEntry = Schema.Struct({
  id: PriceChangeId,
  change: PriceChange,
  /** The products that it names. */
  products: Schema.Array(ProductName),
  state: PriceChangeState,
  day: CalendarDate.CalendarDate,
  count: Schema.Int,
  /** How many customers have not got the mail, although it was sent. */
  unreached: Schema.Int,
  /** The currency of its prices. Of a product with several it is the one of its first price. */
  currency: Currency,
  /**
   * The price of now, and what it becomes. Null if there is not one that stands for all: what customers have costs one
   * thing alone, and a product its first price.
   */
  price: Schema.NullOr(Schema.Struct({ now: Money, next: Money })),
  /** What the prices bring in by the month, as it was reckoned when it was planned. */
  monthly: Schema.Struct(Worth),
});
export type PriceChangeEntry = typeof PriceChangeEntry.Type;

export const PriceChangeCounts = Schema.Record(PriceChangeState, Schema.Int);
export type PriceChangeCounts = typeof PriceChangeCounts.Type;

/** What becomes of the price of one service or domain. */
export const RepricedState = Schema.Literals([
  "planned",
  /** The new price is agreed. */
  "applied",
  /** It got another price or plan before, has ended, or the change was withdrawn. */
  "dropped",
]);
export type RepricedState = typeof RepricedState.Type;

export const PriceChangeView = Schema.Struct({
  ...PriceChangeEntry.fields,
  customers: Schema.Int,
  prices: Schema.Array(PriceStep),
  begins: PriceChangePreview.fields.begins,
  notice: Schema.NullOr(PriceNotice),
  /** What became of the prices. */
  states: Schema.Record(RepricedState, Schema.Int),
  /** What became of the mails, by customer. */
  mails: Schema.Record(MailState, Schema.Int),
  createdAt: Schema.DateTimeUtc,
  /** Who planned it. */
  admin: Schema.NullOr(Schema.String),
  noticedAt: Schema.NullOr(Schema.DateTimeUtc),
  /** Since when the store has the new prices. */
  listedAt: Schema.NullOr(Schema.DateTimeUtc),
  withdrawnAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type PriceChangeView = typeof PriceChangeView.Type;

export const RepricedEntry = Schema.Struct({
  id: RepricedItemId,
  ...RepricedItem.fields,
  state: RepricedState,
  /** What became of the mail to its customer. Null if there was none. */
  mail: Schema.NullOr(MailState),
});
export type RepricedEntry = typeof RepricedEntry.Type;

export const RepricedFilter = Schema.Struct({
  before: Schema.optionalKey(RepricedItemId),
  state: Schema.optionalKey(RepricedState),
  mail: Schema.optionalKey(MailState),
});
export type RepricedFilter = typeof RepricedFilter.Type;

/** What staff choose from. */
export const PriceChangeChoices = Schema.Struct({
  products: Schema.Array(ProductName),
  extensions: Schema.Array(Extension),
  currencies: Schema.Array(Currency),
  /** For how many days customers are told before. */
  noticeDays: Schema.Int,
});
export type PriceChangeChoices = typeof PriceChangeChoices.Type;
