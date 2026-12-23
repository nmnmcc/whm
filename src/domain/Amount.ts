/**
 * Money: a whole number of a currency's minor unit (cents of USD, yen of JPY).
 *
 * Division is the only operation that can lose something, and all of it
 * happens in `quotient`, which rounds half away from zero as invoices and tax
 * authorities expect. An amount that does not fit in a safe integer is a
 * defect, never a silently wrong number.
 */
import { Array, Number, Option, Order, pipe, Schema, String, Struct } from "effect";

import { expects } from "./Problem.ts";

export const Amount = Schema.Int.pipe(Schema.brand("Amount"));
export type Amount = typeof Amount.Type;

export const zero = Amount.make(0);

const unsigned = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

/** An amount that is not negative, such as a price. */
export const Price = unsigned.pipe(Schema.brand("Amount"));

/** An amount of something, such as a payment. */
export const Positive = Schema.Int.check(Schema.isGreaterThan(0)).pipe(Schema.brand("Amount"));

/** An amount that changes something, in one direction or the other. */
export const NotZero = Amount.check(Schema.makeFilter((amount) => amount !== 0, expects("not_zero")));

export const sum = (self: Amount, that: Amount): Amount => Amount.make(self + that);
export const subtract = (self: Amount, that: Amount): Amount => Amount.make(self - that);
export const negate = (self: Amount): Amount => Amount.make(0 - self);
export const times = (self: Amount, quantity: number): Amount => Amount.make(self * quantity);
export const sumAll = (amounts: Iterable<Amount>): Amount => Amount.make(Number.sumAll(amounts));

const byAmount: Order.Order<Amount> = Order.Number;
export const min = Order.min(byAmount);
export const max = Order.max(byAmount);

const magnitude = (n: bigint): bigint => (n < 0n ? -n : n);

/** `numerator ÷ denominator`, rounded half away from zero, for what is no whole number of amounts until then. */
export const quotient = (numerator: bigint, denominator: bigint): Amount => {
  const divisor = magnitude(denominator);
  const whole = magnitude(numerator) / divisor;
  const rounded = 2n * (magnitude(numerator) % divisor) >= divisor ? whole + 1n : whole;
  return Amount.make(globalThis.Number(numerator < 0n === denominator < 0n ? rounded : -rounded));
};

/** `self × numerator ÷ denominator`, rounded half away from zero. */
export const scale = (self: Amount, numerator: number, denominator: number): Amount =>
  quotient(BigInt(self) * BigInt(numerator), BigInt(denominator));

/**
 * Splits `self` in proportion to `weights` into parts that add up to exactly
 * `self`: what rounding leaves over goes to the largest remainders, the
 * earliest first. Nothing is split if every weight is zero.
 *
 * **Example** (A discount of 10.00 on three lines)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import * as Amount from "#domain/Amount";
 *
 * const parts = Amount.allocate(Amount.Amount.make(1000), [1, 1, 1]);
 *
 * deepStrictEqual(parts, [334, 333, 333]);
 * deepStrictEqual(Amount.sumAll(parts), 1000);
 * ```
 */
export const allocate = (self: Amount, weights: ReadonlyArray<number>): ReadonlyArray<Amount> => {
  const total = BigInt(Number.sumAll(weights));
  if (total === 0n) return Array.map(weights, () => zero);
  const sign = self < 0 ? -1 : 1;
  const shares = Array.map(weights, (weight, index) => {
    const product = magnitude(BigInt(self)) * BigInt(weight);
    return { index, whole: globalThis.Number(product / total), remainder: product % total };
  });
  const left = Math.abs(self) - Number.sumAll(Array.map(shares, Struct.get("whole")));
  const raised = pipe(
    shares,
    Array.sortBy(
      Order.mapInput(Order.flip(Order.BigInt), Struct.get("remainder")),
      Order.mapInput(Order.Number, Struct.get("index")),
    ),
    Array.take(left),
    Array.map(Struct.get("index")),
    (indices) => new Set(indices),
  );
  return Array.map(shares, ({ index, whole }) => Amount.make(sign * (whole + (raised.has(index) ? 1 : 0)) + 0));
};

/**
 * Divides `self` among parts in proportion to their sizes, of which `whole` is the sum, so that the shares add up to
 * exactly `self`. Each share is the difference of two rounded running sums. With the parts below zero last, no running
 * sum is below zero, where rounding goes the other way.
 *
 * **Example** (The net amounts in prices of 10.00 and 5.00 that contain 2.39 of tax)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import * as Amount from "#domain/Amount";
 *
 * const shares = Amount.shares(Amount.Amount.make(1261), [Amount.Amount.make(1000), Amount.Amount.make(500)], Amount.Amount.make(1500));
 *
 * deepStrictEqual(shares, [841, 420]);
 * ```
 */
export const shares = (self: Amount, parts: ReadonlyArray<Amount>, whole: Amount): ReadonlyArray<Amount> =>
  pipe(
    Array.map(parts, (part, index) => ({ index, part })),
    Array.sortWith(({ part }) => part, Order.flip(Order.Number)),
    Array.mapAccum({ before: zero, given: zero }, ({ before, given }, { index, part }) => {
      const running = sum(before, part);
      const now = scale(running, self, whole);
      return [
        { before: running, given: now },
        { index, share: subtract(now, given) },
      ];
    }),
    ([, all]) => Array.map(Array.sortWith(all, Struct.get("index"), Order.Number), Struct.get("share")),
  );

/** The decimal number of `self` in a currency with that many decimals, without grouping. */
export const format = (self: Amount, decimals: number): string => {
  const digits = String.padStart(decimals + 1, "0")(`${Math.abs(self)}`);
  const point = digits.length - decimals;
  const sign = self < 0 ? "-" : "";
  return decimals === 0 ? sign + digits : `${sign}${String.slice(0, point)(digits)}.${String.slice(point)(digits)}`;
};

const decimalNumber = /^([+-]?)(\d*)(?:\.(\d*))?$/;

/**
 * Reads a decimal number such as `12.5` or `-0.01`, as programs write it. More
 * decimals than the currency has are refused, not rounded.
 *
 * **Example** (Only what the currency can hold)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 * import { Option } from "effect";
 *
 * import * as Amount from "#domain/Amount";
 *
 * deepStrictEqual(Amount.parse("12.5", 2), Option.some(1250));
 * deepStrictEqual(Amount.parse("1200", 0), Option.some(1200)); // yen have no decimals
 * deepStrictEqual(Amount.parse("0.005", 2), Option.none());
 * ```
 */
export const parse = (text: string, decimals: number): Option.Option<Amount> =>
  pipe(
    text,
    String.match(decimalNumber),
    Option.filter(([, , whole = "", fraction = ""]) => whole + fraction !== "" && fraction.length <= decimals),
    Option.flatMap(([, sign = "", whole = "", fraction = ""]) =>
      Schema.decodeOption(Amount)(globalThis.Number(`${sign}${whole}${String.padEnd(decimals, "0")(fraction)}`) + 0),
    ),
  );
