/** A currency on offer, and how its amounts are written. */
import { Schema, String } from "effect";

import * as Amount from "./Amount.ts";
import { CurrencyCode } from "./Text.ts";

const Sign = Schema.String.check(Schema.isMaxLength(10));

export const Currency = Schema.Struct({
  code: CurrencyCode,
  prefix: Sign,
  suffix: Sign,
  decimals: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 4 })),
});
export type Currency = typeof Currency.Type;

/** The amount as people read it, such as `-$1,234.50`. */
export const format = (currency: Currency, amount: Amount.Amount): string => {
  const grouped = String.replace(/\B(?=(\d{3})+(?!\d)(\.|$))/g, ",");
  const [whole, fraction] = String.split(Amount.format(Amount.Amount.make(Math.abs(amount)), currency.decimals), ".");
  const number = fraction === undefined ? grouped(whole) : `${grouped(whole)}.${fraction}`;
  return `${amount < 0 ? "-" : ""}${currency.prefix}${number}${currency.suffix}`;
};
