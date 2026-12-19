import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Exit, Option, Schema } from "effect";

import { inDecimals } from "#domain/Money";
import { fromPayPal, fromStripe, toPayPal, toStripe } from "#server/modules/gateways/MinorUnits";

import { money } from "../../support/gateways.ts";

/** Any amount, in currencies of every kind, with any number of decimals that an operator may choose. */
const AnyMoney = Schema.Struct({
  amount: Schema.Int.check(Schema.isBetween({ minimum: -1e12, maximum: 1e12 })),
  code: Schema.Literals(["USD", "JPY", "KWD", "CLF", "ISK", "UGX", "MGA", "HUF", "TWD", "XTS"]),
  decimals: Schema.Literals([0, 1, 2, 3, 4]),
});

const succeeds = <A, E>(effect: Effect.Effect<A, E>) => Effect.map(Effect.exit(effect), Exit.isSuccess);

describe("Amounts at Stripe", () => {
  it.effect("are whole numbers of the units that Stripe counts in", () =>
    Effect.gen(function* () {
      const told = yield* Effect.forEach(
        [
          money(12_345, "USD", 2),
          money(5000, "JPY", 0),
          money(500_000, "JPY", 2),
          money(5, "ISK", 0),
          money(5, "UGX", 0),
          money(5, "MGA", 0),
          money(1500, "HUF", 0),
          money(1500, "TWD", 0),
          money(1_045, "HUF", 2),
          money(1500, "IDR", 0),
          money(5_120, "KWD", 3),
          money(51, "KWD", 1),
        ],
        toStripe,
      );
      assert.deepStrictEqual<ReadonlyArray<number>>(
        told,
        [12_345, 5000, 5000, 500, 500, 5, 150_000, 150_000, 1_045, 150_000, 5_120, 5_100],
      );
    }),
  );

  it.effect("are refused if Stripe has nothing so small", () =>
    Effect.gen(function* () {
      const tooSmall = [money(550, "JPY", 2), money(550, "ISK", 2), money(1, "UGX", 1), money(5_124, "KWD", 3)];
      assert.deepStrictEqual(yield* Effect.forEach(tooSmall, (amount) => succeeds(toStripe(amount))), [
        false,
        false,
        false,
        false,
      ]);
      const { detail, reason } = yield* Effect.flip(toStripe(money(5_124, "KWD", 3)));
      assert.strictEqual(reason, "Refused");
      assert.include(detail, "5.124 KWD");
    }),
  );

  it.effect.prop("come back as they were sent", [AnyMoney], ([{ amount, code, decimals }]) =>
    Effect.gen(function* () {
      const sent = money(amount, code, decimals);
      const units = yield* Effect.option(toStripe(sent));
      if (Option.isSome(units))
        assert.deepStrictEqual(
          inDecimals(fromStripe(units.value, sent.currency.code), decimals),
          Option.some(sent.amount),
        );
    }),
  );

  it.effect.prop("are converted whenever that is exact", [AnyMoney], ([{ amount, code, decimals }]) =>
    Effect.gen(function* () {
      // Hundredths exist of these, so a whole number of them has to pass.
      const isPlain = Array.contains(["USD", "HUF", "TWD", "XTS"], code);
      const hasHundredths = (BigInt(amount) * 100n) % 10n ** BigInt(decimals) === 0n;
      if (isPlain) assert.strictEqual(yield* succeeds(toStripe(money(amount, code, decimals))), hasHundredths);
    }),
  );
});

describe("Amounts at PayPal", () => {
  it.effect("are decimal numbers", () =>
    Effect.gen(function* () {
      const told = yield* Effect.forEach(
        [
          money(12_345, "USD", 2),
          money(5, "USD", 2),
          money(7, "USD", 0),
          money(5000, "JPY", 0),
          money(100_000, "HUF", 2),
          money(1000, "HUF", 0),
          money(300, "TWD", 2),
        ],
        toPayPal,
      );
      assert.deepStrictEqual(told, ["123.45", "0.05", "7.00", "5000", "1000", "1000", "3"]);
    }),
  );

  it.effect("are refused if PayPal has nothing so small", () =>
    Effect.gen(function* () {
      const tooSmall = [money(100_001, "HUF", 2), money(150, "TWD", 2), money(5, "JPY", 1), money(1_234, "USD", 3)];
      assert.deepStrictEqual(yield* Effect.forEach(tooSmall, (amount) => succeeds(toPayPal(amount))), [
        false,
        false,
        false,
        false,
      ]);
    }),
  );

  it.effect("are read with or without zeros", () =>
    Effect.gen(function* () {
      const { code } = money(0, "HUF", 2).currency;
      assert.deepStrictEqual(yield* fromPayPal("1000", code), money(100_000, "HUF", 2));
      assert.deepStrictEqual(yield* fromPayPal("1000.00", code), money(100_000, "HUF", 2));
    }),
  );

  it.effect("are not guessed from what makes no sense", () =>
    Effect.gen(function* () {
      const { code } = money(0, "USD", 2).currency;
      const read = yield* Effect.forEach(["1.234", "1,000.00", "", "1e3", "12 "], (value) =>
        succeeds(fromPayPal(value, code)),
      );
      assert.deepStrictEqual(read, [false, false, false, false, false]);
      const { reason } = yield* Effect.flip(fromPayPal("1e3", code));
      assert.strictEqual(reason, "Unreachable");
    }),
  );

  it.effect.prop("come back as they were sent", [AnyMoney], ([{ amount, code, decimals }]) =>
    Effect.gen(function* () {
      const sent = money(amount, code, decimals);
      const value = yield* Effect.option(toPayPal(sent));
      if (Option.isSome(value)) {
        const back = yield* fromPayPal(value.value, sent.currency.code);
        assert.deepStrictEqual(inDecimals(back, decimals), Option.some(sent.amount));
      }
    }),
  );
});
