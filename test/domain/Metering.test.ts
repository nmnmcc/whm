import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Number, Schema } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import {
  partOf,
  Quantity,
  quantityOf,
  type Scheme,
  state,
  Tariff,
  tariffFor,
  UnitPrice,
  UsagePrices,
  warningFor,
} from "#domain/Metering";
import * as Rate from "#domain/Rate";

const between = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }));

const gigabytes = (count: number) => Quantity.make(count * 1000);
const whole = { days: 31, of: 31 };
const day = (text: string) => CalendarDate.make(text);

/** Prices in cents, from as many gigabytes on. */
const tariff = (included: number, scheme: Scheme, ...steps: Array.NonEmptyReadonlyArray<readonly [number, number]>) =>
  Tariff.make({
    included: gigabytes(included),
    scheme,
    steps: Array.map(steps, ([from, cents]) => ({
      from: gigabytes(from),
      price: UnitPrice.make(Math.round(cents * 10_000)),
    })),
  });

const charges = (...of: Parameters<typeof state>) =>
  Array.map(state(...of).charges, ({ amount, quantity }) => [quantity / 1000, amount]);

describe("What is used", () => {
  it("is counted in thousandths of a gigabyte: all that went through, or the average of what was there", () => {
    assert.strictEqual(quantityOf("traffic", 1536, 3), 1500);
    assert.strictEqual(quantityOf("disk", 1536, 3), 500);
    assert.isNull(quantityOf("disk", 0, 0));
    assert.strictEqual(quantityOf("traffic", 1, 1), 1);
  });

  it("costs nothing up to what is included, and then what the step costs that it is in", () => {
    const steps = [
      [0, 5],
      [1200, 3],
    ] as const;
    const reached = tariff(1000, "reached", ...steps);
    const graduated = tariff(1000, "graduated", ...steps);
    assert.deepStrictEqual(charges("traffic", graduated, gigabytes(1000), whole), []);
    assert.deepStrictEqual(charges("traffic", graduated, gigabytes(1200), whole), [[200, 1000]]);
    assert.deepStrictEqual(charges("traffic", graduated, gigabytes(1250), whole), [
      [200, 1000],
      [50, 150],
    ]);
    assert.deepStrictEqual(charges("traffic", reached, gigabytes(1200), whole), [[200, 1000]]);
    assert.deepStrictEqual(charges("traffic", reached, gigabytes(1250), whole), [[250, 750]]);
    // More is included than the first step has.
    const generous = tariff(1300, "graduated", ...steps);
    assert.deepStrictEqual(charges("traffic", generous, gigabytes(1400), whole), [[100, 300]]);
  });

  it("is paid for by the day if it is there at a time, and else has less included if the plan changed", () => {
    const disk = tariff(10, "graduated", [0, 31]);
    assert.deepStrictEqual(charges("disk", disk, gigabytes(20), { days: 10, of: 31 }), [[10, 100]]);
    const traffic = tariff(310, "graduated", [0, 1], [620, 2]);
    const { charges: made, included } = state("traffic", traffic, gigabytes(300), { days: 10, of: 31 });
    assert.strictEqual(included, 100_000);
    assert.deepStrictEqual(
      Array.map(made, ({ amount, quantity }) => [quantity / 1000, amount]),
      [
        [100, 100],
        [100, 200],
      ],
    );
  });

  it("costs what its quantity and price say, to the last cent", () => {
    // 0.333 GB at 0.0125 cents are nothing, 1.5 GB at 1 cent are 2 cents, and no number is too large.
    assert.deepStrictEqual(charges("traffic", tariff(0, "graduated", [0, 0.0125]), Quantity.make(333), whole), [
      [0.333, 0],
    ]);
    assert.deepStrictEqual(charges("traffic", tariff(0, "graduated", [0, 1]), Quantity.make(1500), whole), [[1.5, 2]]);
    assert.deepStrictEqual(charges("traffic", tariff(0, "graduated", [0, 100_000]), gigabytes(10_000_000), whole), [
      [10_000_000, 1_000_000_000_000],
    ]);
  });

  it.effect.prop(
    "is paid for as much as goes beyond what is included, each step to the last cent",
    [between(0, 1e9), between(0, 1e9), between(0, 1e8), between(0, 1e8)],
    ([used, included, first, second]) =>
      Effect.sync(() => {
        const agreed = Tariff.make({
          included: Quantity.make(included),
          scheme: "graduated",
          steps: [
            { from: Quantity.make(0), price: UnitPrice.make(first) },
            { from: Quantity.make(5e8), price: UnitPrice.make(second) },
          ],
        });
        const { charges: made } = state("traffic", agreed, Quantity.make(used), whole);
        assert.strictEqual(Number.sumAll(Array.map(made, ({ quantity }) => quantity)), Math.max(0, used - included));
        assert.isTrue(
          Array.every(made, ({ amount, price, quantity }) => {
            // Ten million: thousandths of a unit, and prices in 1/10000 of a cent.
            const off = 2n * (BigInt(amount) * 10_000_000n - BigInt(quantity) * BigInt(price));
            return off <= 10_000_000n && off > -10_000_000n;
          }),
        );
      }),
  );

  it("has the discount of the customer in its price", () => {
    const { steps } = tariffFor(
      tariff(0, "graduated", [0, 5]),
      { discount: Rate.Rate.make(Rate.whole / 10), relief: null },
      { taxable: true },
    );
    assert.deepStrictEqual(
      Array.map(steps, ({ price }): number => price),
      [45_000],
    );
  });

  it("is a part of the month if it began, ended or changed within it", () => {
    const [first, middle, next] = [day("2025-03-01"), day("2025-03-11"), day("2025-04-01")];
    const since = { since: first };
    assert.deepStrictEqual(partOf("disk", { start: middle, end: next }, { ...since, changes: false }), {
      days: 21,
      of: 31,
    });
    assert.deepStrictEqual(partOf("disk", { start: first, end: middle }, { ...since, changes: false }), {
      days: 10,
      of: 31,
    });
    // All that a month includes is there from the first day on, and is not taken back.
    assert.deepStrictEqual(partOf("traffic", { start: first, end: middle }, { ...since, changes: false }), {
      days: 31,
      of: 31,
    });
    // Two plans in a month have it all together.
    assert.deepStrictEqual(partOf("traffic", { start: first, end: middle }, { ...since, changes: true }), {
      days: 10,
      of: 31,
    });
    assert.deepStrictEqual(partOf("traffic", { start: middle, end: next }, { ...since, changes: false }), {
      days: 21,
      of: 31,
    });
  });

  it("calls for a warning at 80 and at 100 percent of what is included", () => {
    const at = (used: number) => warningFor({ included: gigabytes(100), used: gigabytes(used) });
    assert.deepStrictEqual([at(79), at(80), at(99), at(100), at(300)], [null, 80, 80, 100, 100]);
    assert.isNull(warningFor({ included: gigabytes(0), used: gigabytes(5) }));
    assert.isNull(warningFor({ included: gigabytes(5), used: null }));
  });

  it("has steps that rise from 0, and each currency and measure once", () => {
    const takes = Schema.is(UsagePrices);
    const prices = [{ currency: "USD", price: 100 }] as const;
    const of = (...from: ReadonlyArray<number>) => [
      {
        metric: "traffic",
        included: 0,
        scheme: "graduated",
        steps: Array.map(from, (each) => ({ from: each, prices })),
      },
    ];
    assert.isTrue(takes(of(0, 10, 20)));
    assert.isFalse(takes(of(10)));
    assert.isFalse(takes(of(0, 10, 10)));
    assert.isFalse(takes(of()));
    assert.isFalse(takes([...of(0), ...of(0)]));
  });
});
