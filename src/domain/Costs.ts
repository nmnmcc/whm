/** What registrars ask of the operator, and what the operator asks of customers for it. */
import { Array, BigDecimal, HashMap, Option, Order, pipe, Predicate, Schema, Struct } from "effect";

import * as Amount from "./Amount.ts";
import { Years } from "./Cart.ts";
import type { Quoted } from "./Money.ts";
import { OwnAmount, worth } from "./OwnAmount.ts";
import * as Rate from "./Rate.ts";
import * as Tax from "./Tax.ts";
import { CurrencyCode } from "./Text.ts";

/** What the operator pays, in whichever currency the registrar charges. */
export const Cost = Schema.Struct({ amount: Schema.BigDecimal, currency: CurrencyCode });
export type Cost = typeof Cost.Type;

/** What a cost is in another currency. A part of the smallest unit counts as a whole one, as nobody shall lose it. */
export const inCurrency = ({ amount }: Pick<Cost, "amount">, from: Quoted, to: Quoted): Amount.Amount => {
  const units = BigDecimal.multiply(amount, BigDecimal.make(1n, -to.decimals));
  const exchanged =
    from.code === to.code
      ? units
      : BigDecimal.divideUnsafe(
          BigDecimal.multiply(units, BigDecimal.fromNumberUnsafe(to.rate)),
          BigDecimal.fromNumberUnsafe(from.rate),
        );
  return Amount.Amount.make(BigDecimal.toNumberUnsafe(BigDecimal.ceil(exchanged)));
};

/** What comes on top of a cost: a share of it, or an amount in the operator's currency. */
export const Markup = Schema.TaggedUnion({
  Share: { rate: Rate.Rate },
  Fixed: { amount: OwnAmount },
});
export type Markup = typeof Markup.Type;

/** What a name costs that the registry wants more for than for others. */
export const PremiumCosts = Schema.Struct({ register: Cost, renew: Cost });
export type PremiumCosts = typeof PremiumCosts.Type;

/** What comes on top of the costs of premium names, which may be less the more they cost. */
export const PremiumPricing = Schema.Struct({
  /** For names that cost less than an amount in the operator's currency. */
  ranges: Schema.Array(Schema.Struct({ below: OwnAmount, markup: Markup })).check(Schema.isMaxLength(20)),
  /** For all that cost more. */
  beyond: Markup,
});
export type PremiumPricing = typeof PremiumPricing.Type;

/** What comes on top of a cost, by the lowest of the limits that it stays below. */
export const premiumMarkup = (cost: Amount.Amount, { beyond, ranges }: PremiumPricing): Markup =>
  pipe(
    ranges,
    Array.filter(({ below }) => cost < below),
    Array.sortBy(Order.mapInput(Order.Number, Struct.get("below"))),
    Array.head,
    Option.match({ onNone: () => beyond, onSome: Struct.get("markup") }),
  );

/** What is left of a price without the taxes that it contains and without its cost. */
export const marginOf = (price: Amount.Amount, cost: Amount.Amount, contained: Tax.Contained | null): Amount.Amount =>
  Amount.subtract(Predicate.isNull(contained) ? price : Tax.net(contained, price), cost);

/** What prices end with, in hundredths of their currency: 95 for 12.95. */
export const Ending = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 99 }));
export type Ending = typeof Ending.Type;

/**
 * Raises a price to the next one with an ending. A currency without hundredths
 * has as much of the ending as its decimals can tell.
 *
 * **Example** (The next price that ends with .95)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { Amount } from "#domain/Amount";
 * import { endingWith } from "#domain/Costs";
 *
 * deepStrictEqual(endingWith(Amount.make(1_210), 95, 2), 1_295);
 * deepStrictEqual(endingWith(Amount.make(1_295), 95, 2), 1_295);
 * deepStrictEqual(endingWith(Amount.make(1_296), 95, 2), 1_395);
 * ```
 */
export const endingWith = (price: Amount.Amount, ending: Ending, decimals: number): Amount.Amount => {
  const unit = 10 ** decimals;
  const last = Math.floor((ending * unit) / 100);
  return Amount.Amount.make(price + ((((last - price) % unit) + unit) % unit));
};

/** How a price is made from a cost. */
const pricing = {
  markup: Markup,
  /** Nothing if prices are what the markup and the taxes make of the cost. */
  ending: Schema.NullOr(Ending),
};
export type Pricing = Schema.Struct<typeof pricing>["Type"];

/** From what something costs the operator to what a customer pays for it. All but the cost and the price come on top of what is before. */
export const PriceSteps = Schema.Struct({
  cost: Amount.Amount,
  markup: Amount.Amount,
  /** The taxes that prices contain. */
  taxes: Amount.Amount,
  /** What it is raised by to have its ending. */
  raise: Amount.Amount,
  price: Amount.Amount,
});
export type PriceSteps = typeof PriceSteps.Type;

/**
 * What is asked for something that costs so much in `to`, where fixed markups
 * are in `own`. The markup is what the operator keeps, so the taxes that prices
 * contain come on top of it, and the ending comes last.
 */
export const stepsOf = (
  cost: Amount.Amount,
  { ending, markup }: Pricing,
  { contained, own, to }: { readonly own: Quoted; readonly to: Quoted; readonly contained: Tax.Contained | null },
): PriceSteps => {
  const added = Markup.match(markup, {
    Share: ({ rate }) => Rate.of(cost, rate),
    Fixed: ({ amount }) => worth(amount, own, to),
  });
  const left = Amount.sum(cost, added);
  const whole = Predicate.isNull(contained) ? left : Tax.gross(contained, left);
  const price = Predicate.isNull(ending) ? whole : endingWith(whole, ending, to.decimals);
  return {
    cost,
    markup: added,
    taxes: Amount.subtract(whole, left),
    raise: Amount.subtract(price, whole),
    price,
  };
};

/** How the prices of an extension are made from what it costs. It stays with the extension. */
export const PriceRule = Schema.Struct({
  ...pricing,
  /** For how many years at most domains are offered. Those after the first cost what renewals do. */
  years: Years,
  /** Whether the fee for a domain in redemption follows its cost as well. */
  redemption: Schema.Boolean,
  /** Whether a price stays that is higher than what the rule makes. */
  onlyRaises: Schema.Boolean,
  /** Whether the prices follow by themselves once the registrar asks something else. */
  isAutomatic: Schema.Boolean,
});
export type PriceRule = typeof PriceRule.Type;

/** What nobody loses by, as long as staff have not said how they make their prices. */
const cautious = PriceRule.make({
  markup: Markup.make({ _tag: "Share", rate: Rate.Rate.make(20_000) }),
  ending: null,
  years: Years.make(10),
  redemption: true,
  onlyRaises: true,
  isAutomatic: false,
});

/** The rule that most extensions have, by which a further one begins. */
export const mostUsed = (rules: ReadonlyArray<PriceRule>): PriceRule =>
  pipe(
    Array.reduce(rules, HashMap.empty<PriceRule, number>(), (times, rule) =>
      HashMap.set(times, rule, Option.getOrElse(HashMap.get(times, rule), () => 0) + 1),
    ),
    HashMap.toEntries,
    Array.sortBy(Order.flip(Order.mapInput(Order.Number, ([, times]: readonly [PriceRule, number]) => times))),
    Array.head,
    Option.match({ onNone: () => cautious, onSome: ([rule]) => rule }),
  );

const OptionalAmount = Schema.NullOr(Amount.Amount);

/** What is paid for a domain: for a year, or to get it back from redemption. */
export const Kind = Schema.Literals(["register", "transfer", "renew", "redemption"]);
export type Kind = typeof Kind.Type;

/** An amount for each of these. */
export const Yearly = Schema.Struct({
  register: OptionalAmount,
  transfer: OptionalAmount,
  renew: OptionalAmount,
  redemption: OptionalAmount,
});
export type Yearly = typeof Yearly.Type;

/** What a registrar asks for each of these, in its own currency. */
export const Asked = Schema.Struct({
  register: Schema.NullOr(Cost),
  transfer: Schema.NullOr(Cost),
  renew: Schema.NullOr(Cost),
  redemption: Schema.NullOr(Cost),
});
export type Asked = typeof Asked.Type;
