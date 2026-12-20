/** What registrars ask of the operator, and what the operator asks of customers for it. */
import { Array, BigDecimal, Option, Order, pipe, Predicate, Schema, Struct } from "effect";

import * as Amount from "./Amount.ts";
import { Years } from "./Cart.ts";
import { SomeExtensions } from "./Extensions.ts";
import { ExtensionCategoryId } from "./Ids.ts";
import { RegistrarName } from "./Modules.ts";
import { convert, Currency, type Quoted } from "./Money.ts";
import * as Rate from "./Rate.ts";
import { CurrencyCode, Extension } from "./Text.ts";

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
  Fixed: { amount: Amount.Price },
});
export type Markup = typeof Markup.Type;

/** What a name costs that the registry wants more for than for others. */
export const PremiumCosts = Schema.Struct({ register: Cost, renew: Cost });
export type PremiumCosts = typeof PremiumCosts.Type;

/** What comes on top of the costs of premium names, which may be less the more they cost. */
export const PremiumPricing = Schema.Struct({
  /** For names that cost less than an amount in the operator's currency. */
  ranges: Schema.Array(Schema.Struct({ below: Amount.Price, markup: Markup })).check(Schema.isMaxLength(20)),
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

/** How prices are made from what the registrar asks. */
const pricing = {
  markup: Markup,
  /** Nothing if prices are what the markup makes of them. */
  ending: Schema.NullOr(Ending),
};
export type Pricing = Schema.Struct<typeof pricing>["Type"];

/** What is asked for something that costs so much in `to`, where fixed markups are in `own`. */
export const priceOf = (
  cost: Amount.Amount,
  { ending, markup }: Pricing,
  { own, to }: { readonly own: Quoted; readonly to: Quoted },
): Amount.Amount => {
  const price = Amount.sum(
    cost,
    Markup.match(markup, {
      Share: ({ rate }) => Rate.of(cost, rate),
      Fixed: ({ amount }) => convert(amount, own, to),
    }),
  );
  return Predicate.isNull(ending) ? price : endingWith(price, ending, to.decimals);
};

/** What staff take over from a registrar. Its domains are registered there from then on. */
export const PriceAdoption = Schema.Struct({
  extensions: SomeExtensions,
  ...pricing,
  /** For how many years at most the extensions are offered. Those after the first cost what renewals do. */
  years: Years,
  /** Whether the fee for a domain in redemption follows its cost as well. */
  redemption: Schema.Boolean,
  /** What extensions get that are not on sale yet. */
  authCodeRequired: Schema.Boolean,
  categories: Schema.UniqueArray(ExtensionCategoryId).check(Schema.isMaxLength(50)),
});
export type PriceAdoption = typeof PriceAdoption.Type;

const OptionalAmount = Schema.NullOr(Amount.Amount);

/** What a year costs, and what it costs to get a domain back from redemption. */
const Yearly = Schema.Struct({
  register: OptionalAmount,
  transfer: OptionalAmount,
  renew: OptionalAmount,
  redemption: OptionalAmount,
});
export type Yearly = typeof Yearly.Type;

/** What an extension costs at a registrar beside what it costs customers, both in the currency of the operator. */
export const ExtensionCost = Schema.Struct({
  extension: Extension,
  costs: Yearly,
  /** Nothing if it is not on sale. */
  offer: Schema.NullOr(Schema.Struct({ registrar: Schema.NullOr(RegistrarName), prices: Yearly })),
});
export type ExtensionCost = typeof ExtensionCost.Type;

export const RegistrarCosts = Schema.Struct({
  currency: Currency,
  /** Currencies that the registrar asks and wsctl has no rate for. Costs in them are left out. */
  withoutRate: Schema.Array(CurrencyCode),
  extensions: Schema.Array(ExtensionCost),
});
export type RegistrarCosts = typeof RegistrarCosts.Type;
