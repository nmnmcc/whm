import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Schema } from "effect";

import { Amount } from "#domain/Amount";
import { inAnother } from "#domain/PricedRules";
import { Settings } from "#domain/Settings";

const settings = Schema.decodeUnknownEffect(Settings);

describe("Rules with amounts", () => {
  it.effect("say the same in another currency", () =>
    Effect.gen(function* () {
      const own = yield* settings({
        minimumPayout: 2500,
        creditMinimum: 1000,
        projectRate: 4500,
        lateFee: { after: 5, fee: { _tag: "Share", rate: 10_000 }, minimum: 500 },
        commission: { _tag: "Fixed", amount: 200 },
        premiumDomains: {
          ranges: [{ below: 5000, markup: { _tag: "Fixed", amount: 1000 } }],
          beyond: { _tag: "Share", rate: 50_000 },
        },
      });
      const other = yield* settings({
        minimumPayout: 5000,
        creditMinimum: 2000,
        projectRate: 9000,
        lateFee: { after: 5, fee: { _tag: "Share", rate: 10_000 }, minimum: 1000 },
        commission: { _tag: "Fixed", amount: 400 },
        premiumDomains: {
          ranges: [{ below: 10_000, markup: { _tag: "Fixed", amount: 2000 } }],
          beyond: { _tag: "Share", rate: 50_000 },
        },
      });
      assert.deepStrictEqual({ ...own, ...inAnother(own, (amount) => Amount.make(amount * 2)) }, other);
    }),
  );

  it.effect("propose each amount of credit once, and never nothing", () =>
    Effect.gen(function* () {
      const { creditSteps } = inAnother(yield* settings({ creditSteps: [10, 1000, 1040, 2000] }), (amount) =>
        Amount.make(Math.round(amount / 100)),
      );
      assert.deepStrictEqual(
        creditSteps,
        Array.map([1, 10, 20], (step) => Amount.make(step)),
      );
    }),
  );
});
