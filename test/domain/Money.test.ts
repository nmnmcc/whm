import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Option, Record, Schema } from "effect";

import * as Amount from "#domain/Amount";
import * as Discount from "#domain/Discount";
import { usualDecimals } from "#domain/Money";
import * as Rate from "#domain/Rate";
import * as Tax from "#domain/Tax";
import { CurrencyCode } from "#domain/Text";

const between = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));
const Money = between(-1_000_000_000, 1_000_000_000).pipe(Schema.brand("Amount"));
const Price = between(0, 1_000_000_000).pipe(Schema.brand("Amount"));
const TaxRate = between(0, 50_000).pipe(Schema.brand("Rate"));
const Decimals = between(0, 4);

const policy = (
  tax1: number,
  tax2: number,
  { compound = false, inclusive = false, perLine = false }: Partial<Omit<Tax.Policy, "tax1" | "tax2">> = {},
): Tax.Policy => ({
  tax1: { name: { en: "VAT" }, rate: Rate.Rate.make(tax1) },
  tax2: { name: { en: "City" }, rate: Rate.Rate.make(tax2) },
  compound,
  inclusive,
  perLine,
  reverseCharge: false,
});

const taxedLines = (...amounts: ReadonlyArray<number>) =>
  Array.map(amounts, (amount) => ({ amount: Amount.Amount.make(amount), taxable: true }));

describe("Amount", () => {
  it.effect.prop("is read as it is written", [Money, Decimals], ([amount, decimals]) =>
    Effect.sync(() => {
      assert.deepStrictEqual(Amount.parse(Amount.format(amount, decimals), decimals), Option.some(amount));
    }),
  );

  it.effect.prop("is split without a remainder", [Money, Schema.Array(between(0, 1000))], ([amount, weights]) =>
    Effect.sync(() => {
      const parts = Amount.allocate(amount, weights);
      assert.strictEqual(Amount.sumAll(parts), Array.some(weights, (weight) => weight > 0) ? amount : Amount.zero);
      assert.isTrue(Array.every(parts, (part) => part === 0 || part < 0 === amount < 0));
    }),
  );

  it("rounds half away from zero", () => {
    assert.strictEqual(Amount.scale(Amount.Amount.make(5), 1, 2), 3);
    assert.strictEqual(Amount.scale(Amount.Amount.make(-5), 1, 2), -3);
    assert.strictEqual(Amount.scale(Amount.Amount.make(4), 1, 3), 1);
  });

  it("refuses more decimals than the currency has", () => {
    assert.deepStrictEqual(Amount.parse("1234.50", 2), Option.some(Amount.Amount.make(123_450)));
    assert.deepStrictEqual(Amount.parse("1.005", 2), Option.none());
    assert.deepStrictEqual(Amount.parse("12,50", 2), Option.none());
    assert.deepStrictEqual(Amount.parse("", 2), Option.none());
    assert.deepStrictEqual(Amount.parse(".", 2), Option.none());
  });
});

describe("Currency", () => {
  it("has the decimals of ISO 4217, also where everyday use has dropped them", () => {
    const decimals = { USD: 2, HUF: 2, IDR: 2, JPY: 0, IQD: 3, KWD: 3, CLF: 4 };
    assert.deepStrictEqual(
      Record.map(decimals, (_, code) => usualDecimals(CurrencyCode.make(code))),
      decimals,
    );
  });
});

describe("Tax", () => {
  it("is added to the prices", () => {
    const lines = [
      { amount: Amount.Amount.make(10_000), taxable: true },
      { amount: Amount.Amount.make(500), taxable: false },
    ];
    assert.deepStrictEqual(Tax.compute(policy(20_000, 10_000), lines), {
      subtotal: Amount.Amount.make(10_500),
      tax1: Amount.Amount.make(2000),
      tax2: Amount.Amount.make(1000),
      total: Amount.Amount.make(13_500),
    });
    assert.strictEqual(Tax.compute(policy(20_000, 10_000, { compound: true }), lines).tax2, 1200);
  });

  it.effect.prop(
    "adds up, and is never negative",
    [
      Schema.Array(Schema.Struct({ amount: Money, taxable: Schema.Boolean })),
      TaxRate,
      TaxRate,
      Schema.Struct({ compound: Schema.Boolean, inclusive: Schema.Boolean, perLine: Schema.Boolean }),
    ],
    ([lines, rate1, rate2, how]) =>
      Effect.sync(() => {
        const totals = Tax.compute(policy(rate1, rate2, how), lines);
        assert.strictEqual(totals.total, totals.subtotal + totals.tax1 + totals.tax2);
        assert.isAtLeast(totals.tax1, 0);
        assert.isAtLeast(totals.tax2, 0);
        const sum = Amount.sumAll(Array.map(lines, (line) => line.amount));
        assert.strictEqual(how.inclusive ? totals.total : totals.subtotal, sum);
      }),
  );
});

const sharesOf = (own: Tax.Policy, amount: number): Tax.Shares => {
  const lines = taxedLines(amount);
  const totals = Tax.compute(own, lines);
  return {
    subtotal: totals.subtotal,
    taxes: Tax.charges(own, lines, ({ en = "" }) => en, totals),
    taxInclusive: own.inclusive,
  };
};

const seen = (shares: Tax.Shares | null) =>
  shares && [shares.subtotal, ...Array.map(shares.taxes, ({ amount, base, rate }) => [rate, base, amount])];

describe("What several sums come to together", () => {
  it("has each tax once, with all that it is charged on", () => {
    const none = { name: {}, rate: Rate.zero };
    const [usual, reduced] = [
      { ...policy(19_000, 0), tax2: none },
      { ...policy(7000, 0), tax2: none },
    ];
    const all = Tax.together([sharesOf(usual, 1000), sharesOf(reduced, 500), sharesOf(usual, 2000)]);
    assert.deepStrictEqual(seen(all), [3500, [19_000, 3000, 570], [7000, 500, 35]]);
  });

  it("is not told where some contain their taxes and others do not", () => {
    const inclusive = policy(19_000, 0, { inclusive: true });
    assert.isNull(Tax.together([sharesOf(inclusive, 1190), sharesOf(policy(19_000, 0), 1000)]));
    assert.isNotNull(Tax.together([sharesOf(inclusive, 1190)]));
  });
});

describe("Tax, rounded for each line", () => {
  it("adds up what was rounded", () => {
    // 19 % of 0.13 are 2.47 cents, and of 0.39 they are 7.41.
    const three = taxedLines(13, 13, 13);
    assert.strictEqual(Tax.compute(policy(19_000, 0), three).tax1, 7);
    assert.strictEqual(Tax.compute(policy(19_000, 0, { perLine: true }), three).tax1, 6);
    // 0.16 contain 2.55 cents, and 0.48 contain 7.66.
    const gross = Tax.compute(policy(19_000, 0, { perLine: true, inclusive: true }), taxedLines(16, 16, 16));
    assert.deepStrictEqual([gross.subtotal, gross.tax1, gross.total], [39, 9, 48]);
  });

  it("never leaves less than nothing", () => {
    // Twice 0.38 cents are nothing, and 0.57 cents that are given back are one.
    assert.strictEqual(Tax.compute(policy(19_000, 0, { perLine: true }), taxedLines(2, 2, -3)).tax1, 0);
  });
});

describe("Discount", () => {
  it.effect.prop("never exceeds the price", [Discount.Discount, Price, Price], ([discount, price, setup]) =>
    Effect.sync(() => {
      // One of its own currencies, if it has any.
      const currency = CurrencyCode.make("amounts" in discount ? (Record.keys(discount.amounts)[0] ?? "EUR") : "EUR");
      const off = Discount.off(discount, { price, setup }, currency);
      assert.isTrue(off.price >= 0 && off.price <= price);
      assert.isTrue(off.setup >= 0 && off.setup <= setup);
    }),
  );
});
