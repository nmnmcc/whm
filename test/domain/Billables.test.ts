import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Schema } from "effect";

import * as Amount from "#domain/Amount";
import { BillableInput, costOf, following, type Plan, planned } from "#domain/Billables";
import { CalendarDate } from "#domain/CalendarDate";

const on = (day: string) => CalendarDate.make(day);

/** The days of a plan, no more than ten. */
const daysOf = (first: Plan): ReadonlyArray<string | undefined> =>
  Array.unfold({ plan: first, count: 0 }, ({ count, plan }: { readonly plan: Plan | null; readonly count: number }) =>
    plan === null || count === 10
      ? Option.none()
      : Option.some(["day" in plan ? plan.day : undefined, { plan: following(plan), count: count + 1 }] as const),
  );

describe("Billables", () => {
  it("cost an amount, or hours to the last cent", () => {
    const rate = Amount.Amount.make(8005);
    assert.strictEqual(costOf({ _tag: "Fixed", amount: rate }), 8005);
    assert.strictEqual(costOf({ _tag: "Hours", hours: 1.25, rate }), 10_006);
    assert.strictEqual(costOf({ _tag: "Hours", hours: 0.07, rate }), 560);
  });

  it("take hours with two decimals", () => {
    const isRight = Schema.is(BillableInput);
    const worked = (hours: number) =>
      isRight({
        description: "Work",
        worth: { _tag: "Hours", hours, rate: Amount.Amount.make(100) },
        taxable: true,
        plan: { _tag: "Held" },
      });
    assert.deepStrictEqual(Array.map([1.15, 0.01, 0.001, 0, -1, 1.005], worked), [
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it("come again as often as planned, and keep to the last day of short months", () => {
    const monthly = planned({ _tag: "Every", day: on("2025-01-31"), every: 1, step: "month", left: 4 }, null);
    assert.deepStrictEqual(daysOf(monthly), ["2025-01-31", "2025-02-28", "2025-03-31", "2025-04-30"]);
    // Who changes something else of it in February does not move it to the 28th for ever.
    const february = following(monthly);
    assert.deepStrictEqual(february?._tag === "Every" ? planned({ ...february, left: 2 }, february) : undefined, {
      _tag: "Every",
      day: on("2025-02-28"),
      every: 1,
      step: "month",
      left: 2,
      anchor: 31,
    });
    const thrice = (every: number, step: "day" | "week" | "year") =>
      daysOf(planned({ _tag: "Every", day: on("2024-02-29"), every, step, left: 3 }, null));
    assert.deepStrictEqual(thrice(10, "day"), ["2024-02-29", "2024-03-10", "2024-03-20"]);
    assert.deepStrictEqual(thrice(2, "week"), ["2024-02-29", "2024-03-14", "2024-03-28"]);
    assert.deepStrictEqual(thrice(1, "year"), ["2024-02-29", "2025-02-28", "2026-02-28"]);
    assert.lengthOf(
      daysOf(planned({ _tag: "Every", day: on("2024-02-29"), every: 1, step: "day", left: null }, null)),
      10,
    );
  });

  it("are over after one time otherwise", () => {
    assert.deepStrictEqual(
      Array.map([{ _tag: "Held" }, { _tag: "NextInvoice" }, { _tag: "On", day: on("2025-01-31") }] as const, following),
      [null, null, null],
    );
  });
});
