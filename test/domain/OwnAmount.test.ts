import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Schema } from "effect";

import { Amount } from "#domain/Amount";
import { converting, holds, inAnother, OwnAmount, worth } from "#domain/OwnAmount";
import * as Rate from "#domain/Rate";
import { CurrencyCode } from "#domain/Text";

const dollar = { code: CurrencyCode.make("USD"), rate: 1, decimals: 2 };
const yen = { code: CurrencyCode.make("JPY"), rate: 150, decimals: 0 };
const cents = (amount: number) => OwnAmount.make(amount);

describe("An amount in the default currency", () => {
  it("is worth something in every other one", () => {
    assert.strictEqual(worth(cents(1000), dollar, yen), Amount.make(1500));
  });

  it("says the same in another one, and never nothing if it was something", () => {
    const into = converting(dollar, yen);
    assert.deepStrictEqual(Array.map([cents(0), cents(1), cents(1000)], into), [cents(0), cents(2), cents(1500)]);
    assert.strictEqual(converting(yen, { ...dollar, rate: 0.001 })(cents(1)), cents(1));
  });
});

describe("What holds such amounts", () => {
  const Fee = Schema.TaggedUnion({ Share: { rate: Rate.Rate }, Fixed: { amount: OwnAmount } });
  const Rules = Schema.Struct({
    name: Schema.String,
    count: Schema.Int,
    fee: Schema.NullOr(Fee),
    steps: Schema.Array(OwnAmount),
    ranges: Schema.Array(Schema.Struct({ below: OwnAmount, price: Amount })),
  });
  type Rules = typeof Rules.Type;
  const rules: Rules = {
    name: "One",
    count: 100,
    fee: { _tag: "Fixed", amount: cents(200) },
    steps: [cents(100), cents(101), cents(200)],
    ranges: [{ below: cents(1000), price: Amount.make(1000) }],
  };
  const inYen = inAnother(Rules);
  const into = converting(dollar, yen);

  it("is found by its schema, however deep they are", () => {
    assert.isTrue(holds(Rules.ast));
    assert.isTrue(holds(Fee.ast));
    assert.isFalse(holds(Schema.Struct({ price: Amount, count: Schema.Int }).ast));
  });

  it("has them all in the other currency, and nothing else has changed", () => {
    assert.deepStrictEqual(
      inYen(rules, into),
      Option.some<Rules>({
        name: "One",
        count: 100,
        fee: { _tag: "Fixed", amount: cents(300) },
        steps: [cents(150), cents(152), cents(300)],
        ranges: [{ below: cents(1500), price: Amount.make(1000) }],
      }),
    );
    const share: Rules = { ...rules, fee: { _tag: "Share", rate: Rate.Rate.make(200) }, steps: [], ranges: [] };
    assert.deepStrictEqual(inYen(share, into), Option.some(share));
  });

  it("offers no amount twice", () => {
    const coarse = converting(dollar, { ...yen, rate: 1 });
    assert.deepStrictEqual(
      Option.map(inYen(rules, coarse), ({ steps }) => steps),
      Option.some([cents(1), cents(2)]),
    );
  });
});
