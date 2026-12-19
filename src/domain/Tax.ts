/** The taxes of an invoice: up to two, added to the prices or contained in them. */
import { Array, pipe, Schema, Struct } from "effect";

import * as Amount from "./Amount.ts";
import * as Rate from "./Rate.ts";

const Level = Schema.Struct({ name: Schema.String, rate: Rate.Rate });

export const Policy = Schema.Struct({
  tax1: Level,
  tax2: Level,
  /** Whether the second tax is also charged on the first. */
  compound: Schema.Boolean,
  /** Whether prices contain the taxes. */
  inclusive: Schema.Boolean,
});
export type Policy = typeof Policy.Type;

export interface Line {
  readonly amount: Amount.Amount;
  readonly taxable: boolean;
}

export const Totals = Schema.Struct({
  subtotal: Amount.Amount,
  tax1: Amount.Amount,
  tax2: Amount.Amount,
  total: Amount.Amount,
});
export type Totals = typeof Totals.Type;

const amountOf: (lines: ReadonlyArray<Line>) => Amount.Amount = (lines) =>
  Amount.sumAll(Array.map(lines, Struct.get("amount")));

/**
 * Taxes the sum of the taxable lines, not each line: the tax is the same
 * however the lines are split, and each tax is rounded once. A sum that is
 * not positive is not taxed.
 */
export const compute = (policy: Policy, lines: ReadonlyArray<Line>): Totals => {
  const subtotal = amountOf(lines);
  const taxable = pipe(lines, Array.filter(Struct.get("taxable")), amountOf);
  const [rate1, rate2] = [policy.tax1.rate, policy.tax2.rate];
  if (taxable <= 0) return { subtotal, tax1: Amount.zero, tax2: Amount.zero, total: subtotal };

  if (!policy.inclusive) {
    const tax1 = Rate.of(taxable, rate1);
    const tax2 = Rate.of(policy.compound ? Amount.sum(taxable, tax1) : taxable, rate2);
    return { subtotal, tax1, tax2, total: Amount.sumAll([subtotal, tax1, tax2]) };
  }

  // The net amount is rounded once, and what is left is divided exactly, so
  // that the net amount and the taxes always add up to the price.
  const net = policy.compound
    ? Rate.net(Rate.net(taxable, rate1), rate2)
    : Rate.net(taxable, Rate.Rate.make(rate1 + rate2));
  const weights = policy.compound ? [rate1 * Rate.whole, rate2 * (Rate.whole + rate1)] : [rate1, rate2];
  const [tax1 = Amount.zero, tax2 = Amount.zero] = Amount.allocate(Amount.subtract(taxable, net), weights);
  return { subtotal: Amount.subtract(subtotal, Amount.sum(tax1, tax2)), tax1, tax2, total: subtotal };
};
