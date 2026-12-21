/**
 * Amounts as payment processors write them.
 *
 * The operator decides how many decimals the amounts of a currency have, and
 * a processor has decided the same for itself: by ISO 4217, with exceptions of
 * its own. An amount for a processor is converted exactly or refused, since a
 * rounded one would not be what the invoice says. An amount from a processor
 * keeps the decimals that it has there.
 */
import { Effect, Option } from "effect";

import * as Amount from "#domain/Amount";
import { inDecimals, type Money, usualDecimals } from "#domain/Money";
import type { CurrencyCode } from "#domain/Text";

import { type ModuleError, refused, unreachable } from "../ModuleError.ts";

/** The decimals of a processor, where they are not those of ISO 4217. */
type Decimals = Readonly<Record<string, number>>;

/**
 * Stripe still counts in hundredths of ISK and UGX, which have lost theirs,
 * and knows none of MGA. HUF and TWD are no exception here: Stripe wants them
 * whole when it pays the operator, not when a customer pays.
 */
const stripe: Decimals = { ISK: 2, MGA: 0, UGX: 2 };

/** PayPal takes these three in whole units only. */
const paypal: Decimals = { HUF: 0, JPY: 0, TWD: 0 };

const decimalsIn = (processor: Decimals, code: CurrencyCode): number => processor[code] ?? usualDecimals(code);

/** What every amount at Stripe must be a multiple of. */
const stripeStep = (code: CurrencyCode): number => {
  // There are no fractions of these two, although Stripe counts them.
  if (code === "ISK" || code === "UGX") return 100;
  // Card networks want the last of three decimals to be zero.
  return decimalsIn(stripe, code) === 3 ? 10 : 1;
};

/** Refuses an amount that has more digits than the processor takes. */
const orRefuse = <A>(converted: Option.Option<A>, { amount, currency }: Money): Effect.Effect<A, ModuleError> =>
  Option.match(converted, {
    onNone: () =>
      refused(`The processor does not take ${Amount.format(amount, currency.decimals)} ${currency.code} exactly.`),
    onSome: Effect.succeed,
  });

/** An amount as the whole number that Stripe writes it as. */
export const toStripe = (money: Money): Effect.Effect<Amount.Amount, ModuleError> => {
  const { code } = money.currency;
  const units = Option.filter(inDecimals(money, decimalsIn(stripe, code)), (number) => number % stripeStep(code) === 0);
  return orRefuse(units, money);
};

export const fromStripe = (units: Amount.Amount, code: CurrencyCode): Money => ({
  amount: units,
  currency: { code, decimals: decimalsIn(stripe, code) },
});

/** An amount as the whole number of cents that GoCardless writes it as. All of its currencies have cents. */
export const toGoCardless = (money: Money): Effect.Effect<Amount.Amount, ModuleError> =>
  orRefuse(inDecimals(money, 2), money);

export const fromGoCardless = (units: Amount.Amount, code: CurrencyCode): Money => ({
  amount: units,
  currency: { code, decimals: 2 },
});

/** An amount as the decimal number that PayPal writes it as. */
export const toPayPal = (money: Money): Effect.Effect<string, ModuleError> => {
  const decimals = decimalsIn(paypal, money.currency.code);
  const written = Option.map(inDecimals(money, decimals), (amount) => Amount.format(amount, decimals));
  return orRefuse(written, money);
};

/** Authorize.net writes decimal numbers, and all of its currencies have two decimals. */
export const toAuthorizeNet = (money: Money): Effect.Effect<string, ModuleError> =>
  orRefuse(
    Option.map(inDecimals(money, 2), (amount) => Amount.format(amount, 2)),
    money,
  );

/** Reads an amount of Authorize.net, which its notifications and some answers write as a number of JSON. */
export const fromAuthorizeNet = (value: string | number, code: CurrencyCode): Effect.Effect<Money, ModuleError> =>
  Option.match(Amount.parse(`${value}`, 2), {
    onNone: () => unreachable(`Authorize.net wrote an amount that makes no sense: ${value} ${code}.`),
    onSome: (amount) => Effect.succeed({ amount, currency: { code, decimals: 2 } }),
  });

/** Mollie writes ISK and JPY in whole units, and all of its other currencies with two decimals. */
const mollieDecimals = (code: CurrencyCode): number => (code === "ISK" || code === "JPY" ? 0 : 2);

/** An amount as Mollie writes it: a currency and a decimal number with exactly its decimals. */
export const toMollie = (money: Money): Effect.Effect<{ currency: CurrencyCode; value: string }, ModuleError> => {
  const decimals = mollieDecimals(money.currency.code);
  const written = Option.map(inDecimals(money, decimals), (amount) => ({
    currency: money.currency.code,
    value: Amount.format(amount, decimals),
  }));
  return orRefuse(written, money);
};

export const fromMollie = ({ currency, value }: { readonly currency: CurrencyCode; readonly value: string }) => {
  const decimals = mollieDecimals(currency);
  return Option.match(Amount.parse(value, decimals), {
    onNone: () => unreachable(`Mollie wrote an amount that makes no sense: ${value} ${currency}.`),
    onSome: (amount) => Effect.succeed<Money>({ amount, currency: { code: currency, decimals } }),
  });
};

/** Reads an amount of PayPal, with or without decimals that are zero. */
export const fromPayPal = (value: string, code: CurrencyCode): Effect.Effect<Money, ModuleError> => {
  const decimals = usualDecimals(code);
  return Option.match(Amount.parse(value, decimals), {
    onNone: () => unreachable(`PayPal wrote an amount that makes no sense: ${value} ${code}.`),
    onSome: (amount) => Effect.succeed({ amount, currency: { code, decimals } }),
  });
};
