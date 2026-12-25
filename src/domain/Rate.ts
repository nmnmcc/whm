/** A share, such as a tax rate or a discount, in units of 1/100000: 19 % is 19000. */
import { Option, Schema } from "effect";

import * as Amount from "./Amount.ts";
import { expects } from "./Problem.ts";

const unit = 100_000;

/** A rate of any size, such as a tax. */
export const Rate = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(Schema.brand("Rate"));
export type Rate = typeof Rate.Type;

export const zero = Rate.make(0);
export const whole = Rate.make(unit);

/** A rate of at most all of something, such as a discount. */
export const Share = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: unit }, expects("share"))).pipe(
  Schema.brand("Rate"),
);

export const of = (amount: Amount.Amount, rate: Rate): Amount.Amount => Amount.scale(amount, rate, unit);

/**
 * The part of a gross amount that is the net amount, where `rate` was added to the net.
 *
 * **Example** (German VAT within a price of 119.00)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { Amount } from "#domain/Amount";
 * import { net, Rate } from "#domain/Rate";
 *
 * const vat = Rate.make(19_000);
 *
 * deepStrictEqual(net(Amount.make(11_900), vat), 10_000);
 * ```
 */
export const net = (gross: Amount.Amount, rate: Rate): Amount.Amount => Amount.scale(gross, unit, unit + rate);

/** What a net amount is with a rate added to it. */
export const gross = (left: Amount.Amount, rate: Rate): Amount.Amount => Amount.scale(left, unit + rate, unit);

/** The percentage without trailing zeros, such as `7.25`. */
export const format = (rate: Rate): string => `${rate / (unit / 100)}`;

export const parse = (percent: string): Option.Option<Rate> =>
  Amount.parse(percent, 3).pipe(Option.flatMap(Schema.decodeOption(Rate)));
