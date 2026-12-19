/** What a promotion takes off a price and its setup fee. */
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

/** Whether the discount can be used by someone who pays in `currency`. */
export const isIn = (discount: Discount, currency: CurrencyCode): boolean =>
  "currency" in discount ? discount.currency === currency : true;
