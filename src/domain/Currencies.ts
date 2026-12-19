/** The currencies on offer, as staff edit them. */
import { Schema } from "effect";

import { Currency } from "./Money.ts";
import { CurrencyCode } from "./Text.ts";

/** What is changed of a currency on offer. */
export const CurrencyEdit = Schema.Struct({
  /** They stay as they are once there are amounts in it. */
  decimals: Currency.fields.decimals,
  /** What one unit of the default currency is worth in it. That of the default currency is 1, whatever is given. */
  rate: Schema.Finite.check(Schema.isGreaterThan(0)),
});
export type CurrencyEdit = typeof CurrencyEdit.Type;

export const CurrencyInput = Schema.Struct({ code: CurrencyCode, ...CurrencyEdit.fields });
export type CurrencyInput = typeof CurrencyInput.Type;

export const CurrencyView = Schema.Struct({
  ...CurrencyInput.fields,
  /** Whether it is the one in which the operator thinks. */
  isDefault: Schema.Boolean,
});
export type CurrencyView = typeof CurrencyView.Type;
