/** An amount together with its currency, as it leaves the books for people to read. */
import { Schema } from "effect";

import { Amount } from "./Amount.ts";
import { CurrencyCode } from "./Text.ts";

export const Currency = Schema.Struct({
  code: CurrencyCode,
  /** How many digits the smallest unit has behind the decimal separator: none for JPY, three for KWD. */
  decimals: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 4 })),
});
export type Currency = typeof Currency.Type;

export const Money = Schema.Struct({ amount: Amount, currency: Currency });
export type Money = typeof Money.Type;

/** The decimals of a currency by ISO 4217. They are fixed when an installation begins to use it. */
export const usualDecimals = (code: CurrencyCode): number =>
  new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;

/** A currency with what one unit of the operator's default currency is worth in it. */
export interface Quoted extends Currency {
  readonly rate: number;
}

/** What an amount is worth in another currency, rounded to its smallest unit. */
export const convert = (amount: Amount, from: Quoted, to: Quoted): Amount =>
  from.code === to.code
    ? amount
    : Amount.make(Math.round((amount * to.rate * 10 ** (to.decimals - from.decimals)) / from.rate));
