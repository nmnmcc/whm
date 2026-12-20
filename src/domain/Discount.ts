/** What a promotion takes off a price and its setup fee, and what the group of a customer takes off everything. */
import { Schema } from "effect";

import * as Amount from "./Amount.ts";
import * as Rate from "./Rate.ts";
import { CurrencyCode } from "./Text.ts";

export const Discount = Schema.TaggedUnion({
  Percent: { rate: Rate.Share.check(Schema.isGreaterThan(0)) },
  Fixed: { amount: Amount.Price, currency: CurrencyCode },
  /** Another price, if it is lower. */
  Override: { amount: Amount.Price, currency: CurrencyCode },
  FreeSetup: {},
});
export type Discount = typeof Discount.Type;

export interface Fees {
  readonly price: Amount.Amount;
  readonly setup: Amount.Amount;
}

/** The amounts off, each at most what it is taken off. */
export const off = (discount: Discount, { price, setup }: Fees): Fees =>
  Discount.match(discount, {
    Percent: ({ rate }) => ({ price: Rate.of(price, rate), setup: Rate.of(setup, rate) }),
    Fixed: ({ amount }) => ({ price: Amount.min(price, amount), setup: Amount.zero }),
    Override: ({ amount }) => ({
      price: Amount.max(Amount.zero, Amount.subtract(price, amount)),
      setup: Amount.zero,
    }),
    FreeSetup: () => ({ price: Amount.zero, setup }),
  });

/** What is left of an amount after the discount of the customer's group. */
export const charged = (amount: Amount.Amount, discount: Rate.Rate): Amount.Amount =>
  Amount.subtract(amount, Rate.of(amount, discount));

/**
 * What was agreed for each period of something that recurs, before the
 * discount of the customer's group. It is kept like this so that the discount
 * of the day counts whenever it is invoiced. It is not an `Amount`, so that
 * nobody can charge it or show it to a customer without `due`.
 */
export const Agreed = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(Schema.brand("Agreed"));
export type Agreed = typeof Agreed.Type;

export const agree = (amount: Amount.Amount): Agreed => Agreed.make(amount);

/** What a customer pays of what was agreed. */
export const due = (agreed: Agreed, discount: Rate.Rate): Amount.Amount =>
  charged(Amount.Amount.make(agreed), discount);

/** Whether the discount can be used by someone who pays in `currency`. */
export const isIn = (discount: Discount, currency: CurrencyCode): boolean =>
  "currency" in discount ? discount.currency === currency : true;
