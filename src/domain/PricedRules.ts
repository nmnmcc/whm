/** The rules that hold amounts in the default currency, and what they say in another. */
import { Array, pipe, Predicate } from "effect";

import { Amount, max } from "./Amount.ts";
import { Charge } from "./Charge.ts";
import { Markup } from "./Costs.ts";
import type { SettingsForm } from "./Settings.ts";

/** Whether there is an amount anywhere in a value: `true`, `false`, or both if only some of it is one. */
type Holds<Value> = Value extends Amount
  ? true
  : Value extends ReadonlyArray<infer Each>
    ? Holds<Each>
    : Value extends object
      ? { [Key in keyof Value]: Holds<Value[Key]> }[keyof Value]
      : false;

/** A rule with an amount is one of these by itself, and `inAnother` does not compile without it. */
export type PricedRule = {
  [Rule in keyof SettingsForm]: true extends Holds<SettingsForm[Rule]> ? Rule : never;
}[keyof SettingsForm];
export type PricedRules = Pick<SettingsForm, PricedRule>;

type Convert = (amount: Amount) => Amount;

const smallest = Amount.make(1);

/** A limit that would come to less than the smallest coin is that coin, as otherwise there would be none. */
export const limitIn = (convert: Convert) => (limit: Amount | null) =>
  limit === null ? null : max(convert(limit), smallest);

export const chargeIn = (convert: Convert) =>
  Charge.match({
    Share: (share): Charge => share,
    Fixed: (fixed): Charge => ({ ...fixed, amount: convert(fixed.amount) }),
  });

export const markupIn = (convert: Convert) =>
  Markup.match({
    Share: (share): Markup => share,
    Fixed: (fixed): Markup => ({ ...fixed, amount: convert(fixed.amount) }),
  });

/** What these rules say in another currency. */
export const inAnother = (rules: PricedRules, convert: Convert): PricedRules => {
  const perhaps = (amount: Amount | null) => (amount === null ? null : convert(amount));
  const charge = chargeIn(convert);
  const markup = markupIn(convert);
  return {
    creditMinimum: perhaps(rules.creditMinimum),
    creditMaximum: perhaps(rules.creditMaximum),
    creditLimit: perhaps(rules.creditLimit),
    // In a currency with larger coins two of them can come to the same.
    creditSteps: pipe(
      rules.creditSteps,
      Array.map((step) => max(convert(step), smallest)),
      Array.dedupe,
    ),
    lateFee: Predicate.isNull(rules.lateFee)
      ? null
      : { ...rules.lateFee, fee: charge(rules.lateFee.fee), minimum: perhaps(rules.lateFee.minimum) },
    commission: charge(rules.commission),
    minimumPayout: convert(rules.minimumPayout),
    projectRate: perhaps(rules.projectRate),
    premiumDomains: Predicate.isNull(rules.premiumDomains)
      ? null
      : {
          ranges: Array.map(rules.premiumDomains.ranges, ({ below, markup: added }) => ({
            below: convert(below),
            markup: markup(added),
          })),
          beyond: markup(rules.premiumDomains.beyond),
        },
  };
};
