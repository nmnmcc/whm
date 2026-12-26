/** The taxes of an invoice: up to two, added to the prices or contained in them. */
import { Array, pipe, Record, Schema, Struct } from "effect";

import * as Amount from "./Amount.ts";
import * as Rate from "./Rate.ts";
import { type Translated, TranslatedNotes } from "./Translated.ts";

export const Level = Schema.Struct({
  /** In no language if there is no such tax. One of nothing at all has a name, such as the reason for it. */
  name: TranslatedNotes,
  rate: Rate.Rate,
});
export type Level = typeof Level.Type;

export const Policy = Schema.Struct({
  tax1: Level,
  tax2: Level,
  /** Whether the second tax is also charged on the first. */
  compound: Schema.Boolean,
  /** Whether prices contain the taxes. */
  inclusive: Schema.Boolean,
  /** Whether each tax is rounded for each line and then added up, and not once for the sum. */
  perLine: Schema.Boolean,
  /** Whether no tax is charged because the buyer, a company in another country, owes it there. */
  reverseCharge: Schema.Boolean,
});
export type Policy = typeof Policy.Type;

/** What is needed of a policy to tell how much of a price is taxes. */
export const Contained = Schema.Struct(Struct.pick(Policy.fields, ["compound", "tax1", "tax2"]));
export type Contained = typeof Contained.Type;

/** Whether nothing is charged. */
export const isFree = ({ tax1, tax2 }: Pick<Policy, "tax1" | "tax2">): boolean => tax1.rate === 0 && tax2.rate === 0;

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

const taxed: (lines: ReadonlyArray<Line>) => ReadonlyArray<Line> = Array.filter(Struct.get("taxable"));

/** What is left of a price when the taxes that it contains are taken off. */
export const net = ({ compound, tax1, tax2 }: Contained, gross: Amount.Amount): Amount.Amount =>
  compound ? Rate.net(Rate.net(gross, tax1.rate), tax2.rate) : Rate.net(gross, Rate.Rate.make(tax1.rate + tax2.rate));

/** The price that contains the taxes on what somebody wants to have left of it. */
export const gross = ({ compound, tax1, tax2 }: Contained, left: Amount.Amount): Amount.Amount =>
  compound
    ? Rate.gross(Rate.gross(left, tax2.rate), tax1.rate)
    : Rate.gross(left, Rate.Rate.make(tax1.rate + tax2.rate));

/** Both taxes on an amount. */
const taxesOn = (policy: Policy, taxable: Amount.Amount): readonly [tax1: Amount.Amount, tax2: Amount.Amount] => {
  const [rate1, rate2] = [policy.tax1.rate, policy.tax2.rate];
  if (!policy.inclusive) {
    const tax1 = Rate.of(taxable, rate1);
    return [tax1, Rate.of(policy.compound ? Amount.sum(taxable, tax1) : taxable, rate2)];
  }
  // The net amount is rounded once, and what is left is divided exactly, so
  // that the net amount and the taxes always add up to the price.
  const weights = policy.compound ? [rate1 * Rate.whole, rate2 * (Rate.whole + rate1)] : [rate1, rate2];
  const [tax1 = Amount.zero, tax2 = Amount.zero] = Amount.allocate(
    Amount.subtract(taxable, net(policy, taxable)),
    weights,
  );
  return [tax1, tax2];
};

/**
 * Taxes the sum of the taxable lines, and not each line, unless the policy
 * wants that: so the tax is the same however the lines are split, and each tax
 * is rounded once. A sum that is not positive is not taxed.
 */
export const compute = (policy: Policy, lines: ReadonlyArray<Line>): Totals => {
  const sum = amountOf(lines);
  const taxable = amountOf(taxed(lines));
  const parts = taxable <= 0 ? [] : policy.perLine ? Array.map(taxed(lines), Struct.get("amount")) : [taxable];
  const all = Array.map(parts, (part) => taxesOn(policy, part));
  // Lines that nearly cancel each other out may leave less than nothing after rounding.
  const [tax1, tax2] = [
    Amount.max(Amount.zero, Amount.sumAll(Array.map(all, ([first]) => first))),
    Amount.max(Amount.zero, Amount.sumAll(Array.map(all, ([, second]) => second))),
  ];
  const taxes = Amount.sum(tax1, tax2);
  return policy.inclusive
    ? { subtotal: Amount.subtract(sum, taxes), tax1, tax2, total: sum }
    : { subtotal: sum, tax1, tax2, total: Amount.sum(sum, taxes) };
};

/** What of the taxes falls on each line, so that all of it is what `compute` says. */
export const byLine = (policy: Policy, lines: ReadonlyArray<Line>): ReadonlyArray<Amount.Amount> => {
  const { tax1, tax2 } = compute(policy, lines);
  const taxes = Amount.sum(tax1, tax2);
  const parts = Array.map(lines, ({ amount, taxable }) => (taxable ? amount : Amount.zero));
  return taxes === 0 ? Array.map(lines, () => Amount.zero) : Amount.shares(taxes, parts, Amount.sumAll(parts));
};

/** A tax as a document shows it, with the amount that it is charged on. */
export const Charged = Schema.Struct({
  name: Schema.String,
  rate: Rate.Rate,
  base: Amount.Amount,
  amount: Amount.Amount,
});
export type Charged = typeof Charged.Type;

/**
 * The taxes on some lines, one by one, with their names for the reader. Those
 * of a credit note may differ from what the lines alone come to.
 */
export const charges = (
  policy: Policy,
  lines: ReadonlyArray<Line>,
  translate: (name: Translated) => string,
  { tax1, tax2 }: Pick<Totals, "tax1" | "tax2"> = compute(policy, lines),
): ReadonlyArray<Charged> => {
  const taxable = amountOf(taxed(lines));
  const base = policy.inclusive ? Amount.subtract(taxable, Amount.sum(tax1, tax2)) : taxable;
  return pipe(
    [
      { ...policy.tax1, base, amount: tax1 },
      { ...policy.tax2, base: policy.compound ? Amount.sum(base, tax1) : base, amount: tax2 },
    ],
    Array.map((charged) => ({ ...charged, name: translate(charged.name) })),
    Array.filter((charged) => charged.name !== "" && charged.base > 0),
  );
};

const amountIn = (all: ReadonlyArray<Charged>, part: "amount" | "base"): Amount.Amount =>
  Amount.sumAll(Array.map(all, Struct.get(part)));

/** What of a sum is net, and which taxes are a part of it. */
export const Shares = Schema.Struct({
  subtotal: Amount.Amount,
  taxes: Schema.Array(Charged),
  /** Whether the prices contain the taxes. */
  taxInclusive: Schema.Boolean,
});
export type Shares = typeof Shares.Type;

/** The same of several sums together. Null if some contain their taxes and others do not, as no reader could follow that. */
export const together = (all: Array.NonEmptyReadonlyArray<Shares>): Shares | null => {
  const [{ taxInclusive }] = all;
  if (Array.some(all, (other) => other.taxInclusive !== taxInclusive)) return null;
  const charged: ReadonlyArray<Charged> = Array.flatMap(all, ({ taxes }) => taxes);
  const taxes = pipe(
    charged,
    Array.groupBy((tax) => `${tax.rate} ${tax.name}`),
    Record.values,
    Array.map((alike) => ({ ...alike[0], base: amountIn(alike, "base"), amount: amountIn(alike, "amount") })),
  );
  return { subtotal: Amount.sumAll(Array.map(all, Struct.get("subtotal"))), taxes, taxInclusive };
};
