import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, pipe, Schema } from "effect";

import * as Amount from "#domain/Amount";
import { corrected, creditFor, creditOf } from "#domain/Corrections";
import * as Rate from "#domain/Rate";
import * as Tax from "#domain/Tax";

const between = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));
const Lines = Schema.Array(
  Schema.Struct({ amount: between(1, 10_000_000).pipe(Schema.brand("Amount")), taxable: Schema.Boolean }),
).check(Schema.isMinLength(1), Schema.isMaxLength(6));
const Policy = Schema.Struct({
  tax1: between(0, 30_000).pipe(Schema.brand("Rate")),
  tax2: between(0, 15_000).pipe(Schema.brand("Rate")),
  compound: Schema.Boolean,
  inclusive: Schema.Boolean,
});
const Parts = Schema.Array(between(1, 99)).check(Schema.isMinLength(1), Schema.isMaxLength(8));

const policyOf = ({ compound, inclusive, tax1, tax2 }: typeof Policy.Type): Tax.Policy => ({
  tax1: { name: { en: "VAT" }, rate: tax1 },
  tax2: { name: { en: "City" }, rate: tax2 },
  compound,
  inclusive,
  perLine: false,
  reverseCharge: false,
});

const cents = (amount: number, taxable: boolean): Tax.Line => ({ amount: Amount.Amount.make(amount), taxable });

const note = (totals: Tax.Totals) => ({ ...totals, kind: "credit_note" as const });

const isSound = ({ subtotal, tax1, tax2, total }: Tax.Totals) =>
  total === subtotal + tax1 + tax2 && Math.min(subtotal, tax1, tax2, total) >= 0;

describe("Credit notes", () => {
  it.effect.prop(
    "over each line of an invoice come to the invoice, to the last cent",
    [Policy, Lines],
    ([rates, lines]) =>
      Effect.sync(() => {
        const policy = policyOf(rates);
        const whole = Tax.compute(policy, lines);
        const notes = Array.reduce(lines, [] as ReadonlyArray<ReturnType<typeof note>>, (before, line, index) => {
          const left = corrected(whole, before);
          // The last one takes back all that is left.
          return [
            ...before,
            note(index === lines.length - 1 ? left : creditOf(policy, left, [line], Array.drop(lines, index + 1))),
          ];
        });
        assert.isTrue(Array.every(notes, isSound));
        assert.deepStrictEqual(corrected(whole, notes), {
          subtotal: Amount.zero,
          tax1: Amount.zero,
          tax2: Amount.zero,
          total: Amount.zero,
        });
      }),
  );

  it("over small lines whose taxes round to nothing take back all taxes before an untaxed line", () => {
    // 19 % of 15 cents is 2 cents, but of 3 cents nothing.
    const policy = policyOf({ tax1: Rate.Rate.make(19_000), tax2: Rate.zero, compound: false, inclusive: true });
    const lines = [...Array.replicate(cents(3, true), 5), cents(1, false)];
    const whole = Tax.compute(policy, lines);
    assert.deepStrictEqual(whole, { subtotal: 14, tax1: 2, tax2: 0, total: 16 });
    const notes = Array.reduce(Array.range(0, 4), [] as ReadonlyArray<ReturnType<typeof note>>, (before, index) => [
      ...before,
      note(
        creditOf(
          policy,
          corrected(whole, before),
          Array.take(Array.drop(lines, index), 1),
          Array.drop(lines, index + 1),
        ),
      ),
    ]);
    assert.isTrue(Array.every(notes, isSound));
    assert.deepStrictEqual(corrected(whole, notes), { subtotal: 1, tax1: 0, tax2: 0, total: 1 });
  });

  it.effect.prop(
    "for what is paid back take the same part of each line and tax",
    [Policy, Lines, Parts],
    ([rates, lines, parts]) =>
      Effect.sync(() => {
        const policy = policyOf(rates);
        const amounts = Array.map(lines, ({ amount }) => amount);
        const [left, rest] = Array.reduce(
          parts,
          [Tax.compute(policy, lines), amounts as ReadonlyArray<Amount.Amount>] as const,
          ([before, remaining], percent) => {
            const amount = Amount.scale(before.total, percent, 100);
            if (amount <= 0 || amount >= before.total) return [before, remaining] as const;
            const { lines: taken, totals } = creditFor(amount, before, policy.inclusive, remaining);
            assert.isTrue(isSound(totals));
            assert.strictEqual(Amount.sumAll(taken), policy.inclusive ? totals.total : totals.subtotal);
            return [
              corrected(before, [note(totals)]),
              Array.zipWith(remaining, taken, (line, part) => Amount.subtract(line, part)),
            ] as const;
          },
        );
        assert.isTrue(isSound(left));
        assert.isTrue(Array.every(rest, (line) => line >= 0));
        assert.strictEqual(Amount.sumAll(rest), policy.inclusive ? left.total : left.subtotal);
      }),
  );

  it("leave a discount no larger than it was", () => {
    const lines = Array.map([1000, -333, 250], (amount) => Amount.Amount.make(amount));
    const left = Tax.compute(
      policyOf({ tax1: Rate.zero, tax2: Rate.zero, compound: false, inclusive: false }),
      Array.map(lines, (amount) => ({ amount, taxable: false })),
    );
    const { lines: taken } = creditFor(Amount.Amount.make(100), left, false, lines);
    assert.strictEqual(Amount.sumAll(taken), 100);
    const signs = pipe(
      Array.zipWith(lines, taken, (line, part) => [line, part] as const),
      Array.every(([line, part]) => part === 0 || (part > 0 === line > 0 && Math.abs(part) <= Math.abs(line))),
    );
    assert.isTrue(signs);
  });
});
