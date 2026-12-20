/** New prices for what customers have already, many at once. */
import { Schema } from "effect";

import * as Amount from "./Amount.ts";
import { Years } from "./Cart.ts";
import { Recurring } from "./Cycle.ts";
import { agree, type Agreed } from "./Discount.ts";
import { ProductId } from "./Ids.ts";
import { Currency, Money } from "./Money.ts";
import * as Rate from "./Rate.ts";
import { ProductName } from "./Reference.ts";
import { CurrencyCode, Extension } from "./Text.ts";
import { BilledServiceStatus, DomainStatus, LiveDomainStatus, ServiceStatus } from "./Vocabulary.ts";

/** A service that is billed, or will be once it is set up. */
export const PricedServiceStatus = ServiceStatus.pick(["pending", ...BilledServiceStatus.literals]);
/** A domain that is renewed, or will be once it is registered. */
export const PricedDomainStatus = DomainStatus.pick(["pending", "pending_transfer", ...LiveDomainStatus.literals]);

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
    statuses: Schema.Array(PricedDomainStatus),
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

export const PriceChange = Schema.Struct({
  of: Repriced,
  /** The currency in which the customers pay. */
  currency: CurrencyCode,
  /** Only what costs this now. Otherwise everything that costs something, as what is free is meant to be free. */
  present: Schema.NullOr(Amount.Price),
  price: NewPrice,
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
 * import { Amount, type Price } from "#domain/Amount";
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

/** What a change would do. */
export const PriceChangePreview = Schema.Struct({
  /** How many services or domains get another price, and how many customers have them. */
  count: Schema.Int,
  customers: Schema.Int,
  /** The prices of now with what they become, the most frequent first. */
  prices: Schema.Array(Schema.Struct({ now: Money, next: Money, count: Schema.Int })),
});
export type PriceChangePreview = typeof PriceChangePreview.Type;

/** Nothing is changed if the number is another one than somebody has seen. */
export const PriceChangeOrder = Schema.Struct({ change: PriceChange, count: Schema.Int });
export type PriceChangeOrder = typeof PriceChangeOrder.Type;

/** What staff choose from. */
export const PriceChangeChoices = Schema.Struct({
  products: Schema.Array(ProductName),
  extensions: Schema.Array(Extension),
  currencies: Schema.Array(Currency),
});
export type PriceChangeChoices = typeof PriceChangeChoices.Type;
