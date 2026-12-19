/** An amount together with its currency, as it leaves the books for people to read. */
import { type Option, Schema } from "effect";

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

/** The same amount in a currency with other decimals. Nothing if it has more digits than that currency. */
export const inDecimals = ({ amount, currency }: Money, decimals: number): Option.Option<Amount> => {
  const more = decimals - currency.decimals;
  // Dividing by a power of ten is exact if the result is whole; multiplying by its inverse is not.
  return Schema.decodeOption(Amount)(more < 0 ? amount / 10 ** -more : amount * 10 ** more);
};

/**
 * The decimals of ISO 4217, where they are not two. `Intl` knows others, since
 * it drops those that a country hardly uses any more.
 */
const exceptions: Readonly<Record<string, number>> = {
  BIF: 0,
  CLP: 0,
  DJF: 0,
  GNF: 0,
  ISK: 0,
  JPY: 0,
  KMF: 0,
  KRW: 0,
  PYG: 0,
  RWF: 0,
  UGX: 0,
  UYI: 0,
  VND: 0,
  VUV: 0,
  XAF: 0,
  XOF: 0,
  XPF: 0,
  BHD: 3,
  IQD: 3,
  JOD: 3,
  KWD: 3,
  LYD: 3,
  OMR: 3,
  TND: 3,
  CLF: 4,
  UYW: 4,
};

/** The decimals of a currency by ISO 4217. They are fixed when an installation begins to use it. */
export const usualDecimals = (code: CurrencyCode): number => exceptions[code] ?? 2;

/** A currency with what one unit of the operator's default currency is worth in it. */
export interface Quoted extends Currency {
  readonly rate: number;
}

/** What an amount is worth in another currency, rounded to its smallest unit. */
export const convert = (amount: Amount, from: Quoted, to: Quoted): Amount =>
  from.code === to.code
    ? amount
    : Amount.make(Math.round((amount * to.rate * 10 ** (to.decimals - from.decimals)) / from.rate));
