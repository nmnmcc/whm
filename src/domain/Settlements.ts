/** What payment providers have sent to the bank of the operator: the money of many payments at once, less what they keep. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { GatewayName } from "./Modules.ts";
import { Money } from "./Money.ts";

/** What a payment provider sent to the bank, as staff know it. */
export const SettlementName = Schema.Struct({
  gateway: GatewayName,
  /** What the provider calls it. */
  reference: Schema.String,
  /** The day on which the provider expects it at the bank. */
  day: CalendarDate,
});
export type SettlementName = typeof SettlementName.Type;

/** The same for one of its payments. */
export const SettlementOfPayment = Schema.Struct({
  ...SettlementName.fields,
  /** All that was sent, for this payment and the others. */
  amount: Money,
  /** How many payments of customers wsctl knows to be in it. */
  payments: Schema.Int,
});
export type SettlementOfPayment = typeof SettlementOfPayment.Type;
