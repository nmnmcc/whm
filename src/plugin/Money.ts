/**
 * Amounts as providers write them. The operator decides how many decimals the
 * amounts of a currency have, and a provider has decided the same for itself.
 * An amount for a provider is converted exactly or refused, since a rounded
 * one would not be what the invoice says. An amount from a provider keeps the
 * decimals that it has there.
 *
 * **Example** (Yuan in fen and back)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert"
 * import { Effect } from "effect"
 * import { Domain, Money } from "@nmnmcc/wsctl/plugin"
 *
 * const yuan = Domain.CurrencyCode.make("CNY")
 * const price = Money.fromUnits(Money.Amount.Amount.make(12345), yuan, 2)
 *
 * deepStrictEqual(Effect.runSync(Money.toUnits(price, 2)), 12345)
 * deepStrictEqual(Effect.runSync(Money.toDecimal(price, 2)), "123.45")
 * deepStrictEqual(Effect.runSync(Money.fromDecimal("123.45", yuan, 2, "Alipay")), price)
 * ```
 *
 * @since 0.1.0
 */
import { Effect, Option } from "effect";

import * as Amount from "#domain/Amount";
import { inDecimals, type Money } from "#domain/Money";
import type { CurrencyCode } from "#domain/Text";
import { type ModuleError, refused, unreachable } from "#server/modules/ModuleError";

export * as Amount from "#domain/Amount";
export { inDecimals, type Money, usualDecimals } from "#domain/Money";

/**
 * Refuses an amount that has more digits than the provider takes.
 *
 * @since 0.1.0
 */
export const exactly = <A>(converted: Option.Option<A>, { amount, currency }: Money): Effect.Effect<A, ModuleError> =>
  Option.match(converted, {
    onNone: () =>
      refused(`The provider does not take ${Amount.format(amount, currency.decimals)} ${currency.code} exactly.`),
    onSome: Effect.succeed,
  });

/**
 * An amount as a whole number of the smallest units of a provider, such as fen
 * for yuan with two decimals.
 *
 * @since 0.1.0
 */
export const toUnits = (money: Money, decimals: number): Effect.Effect<Amount.Amount, ModuleError> =>
  exactly(inDecimals(money, decimals), money);

/**
 * An amount that a provider wrote as a whole number of its smallest units.
 *
 * @since 0.1.0
 */
export const fromUnits = (units: Amount.Amount, code: CurrencyCode, decimals: number): Money => ({
  amount: units,
  currency: { code, decimals },
});

/**
 * An amount as a decimal number with exactly as many decimals as the provider
 * writes, such as `123.45`.
 *
 * @since 0.1.0
 */
export const toDecimal = (money: Money, decimals: number): Effect.Effect<string, ModuleError> =>
  exactly(
    Option.map(inDecimals(money, decimals), (amount) => Amount.format(amount, decimals)),
    money,
  );

/**
 * Reads a decimal number that a provider wrote, with at most as many decimals
 * as it has. One that makes no sense says which provider wrote it.
 *
 * @since 0.1.0
 */
export const fromDecimal = (
  text: string,
  code: CurrencyCode,
  decimals: number,
  provider: string,
): Effect.Effect<Money, ModuleError> =>
  Option.match(Amount.parse(text, decimals), {
    onNone: () => unreachable(`${provider} wrote an amount that makes no sense: ${text} ${code}.`),
    onSome: (amount) => Effect.succeed({ amount, currency: { code, decimals } }),
  });
