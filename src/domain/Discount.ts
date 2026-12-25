/** What a promotion takes off a price and its setup fee, and what the terms of a buyer take off everything. */
import { Option, Predicate, Record, Schema } from "effect";

import * as Amount from "./Amount.ts";
import * as Rate from "./Rate.ts";
import * as Tax from "./Tax.ts";
import { CurrencyCode } from "./Text.ts";

/** One amount for each currency. Whoever pays in another one cannot use the discount. */
const amounts = Schema.Record(CurrencyCode, Amount.Price).check(
  Schema.isMinProperties(1, { problem: { _tag: "Missing" } }),
);

export const Discount = Schema.TaggedUnion({
  Percent: { rate: Rate.Share.check(Schema.isGreaterThan(0)) },
  Fixed: { amounts },
  /** Another price, if it is lower. */
  Override: { amounts },
  FreeSetup: {},
});
export type Discount = typeof Discount.Type;

export const DiscountKind = Schema.Literals(["Percent", "Fixed", "Override", "FreeSetup"]);
export type DiscountKind = typeof DiscountKind.Type;

export interface Fees {
  readonly price: Amount.Amount;
  readonly setup: Amount.Amount;
}

/** The amounts off in the currency of the fees, each at most what it is taken off. */
export const off = (discount: Discount, { price, setup }: Fees, currency: CurrencyCode): Fees => {
  const each = (all: typeof amounts.Type, less: (amount: Amount.Amount) => Amount.Amount): Fees => ({
    price: Option.match(Record.get(all, currency), { onNone: () => Amount.zero, onSome: less }),
    setup: Amount.zero,
  });
  return Discount.match(discount, {
    Percent: ({ rate }) => ({ price: Rate.of(price, rate), setup: Rate.of(setup, rate) }),
    Fixed: (fixed) => each(fixed.amounts, (amount) => Amount.min(price, amount)),
    Override: (other) => each(other.amounts, (amount) => Amount.max(Amount.zero, Amount.subtract(price, amount))),
    FreeSetup: () => ({ price: Amount.zero, setup }),
  });
};

/** Why a buyer is charged less than the price in the list. */
export interface Terms {
  /** What their group takes off everything. */
  readonly discount: Rate.Rate;
  /** The taxes that prices contain and that this buyer does not pay, if there are any. */
  readonly relief: Tax.Policy | null;
}

/** Whether a tax is due on something. The price of what is not taxed contains none. */
export interface Taxable {
  readonly taxable: boolean;
}

/** What a buyer is charged of a price in the list, before the taxes that are added to it. */
export const charged = (price: Amount.Amount, { discount, relief }: Terms, { taxable }: Taxable): Amount.Amount => {
  const left = Amount.subtract(price, Rate.of(price, discount));
  return taxable && Predicate.isNotNull(relief) ? Tax.net(relief, left) : left;
};

/**
 * What was agreed for each period of something that recurs, as it would stand
 * in the list. It is kept like this so that the terms of the day count
 * whenever it is invoiced. It is not an `Amount`, so that nobody can charge it
 * or show it to a customer without `due`.
 */
export const Agreed = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(Schema.brand("Agreed"));
export type Agreed = typeof Agreed.Type;

export const agree = (amount: Amount.Amount): Agreed => Agreed.make(amount);

/** What a buyer is charged of what was agreed. */
export const due = (agreed: Agreed, terms: Terms, what: Taxable): Amount.Amount =>
  charged(Amount.Amount.make(agreed), terms, what);

/** Whether the discount can be used by someone who pays in `currency`. */
export const isIn = (discount: Discount, currency: CurrencyCode): boolean =>
  "amounts" in discount ? Record.has(discount.amounts, currency) : true;
