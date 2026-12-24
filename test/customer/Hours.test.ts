import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { spansOf } from "#customer/pages/content/Hours";
import { ClockTime } from "#domain/ClockTime";
import { always } from "#domain/WorkTime";

const day = { from: ClockTime.make("09:00"), until: ClockTime.make("18:00") };
const short = { from: ClockTime.make("10:00"), until: ClockTime.make("14:00") };

const told = (week: Parameters<typeof spansOf>[0]) =>
  Array.map(spansOf(week), ({ shift, span }) => [span.from, span.until, shift.from]);

describe("The hours of the support", () => {
  it("have the days in one that follow each other and are alike, and not those on which nobody is there", () => {
    const week = {
      monday: day,
      tuesday: day,
      wednesday: short,
      thursday: day,
      friday: day,
      saturday: null,
      sunday: null,
    };
    assert.deepStrictEqual(told(week), [
      ["2001-01-01", "2001-01-02", "09:00"],
      ["2001-01-03", "2001-01-03", "10:00"],
      ["2001-01-04", "2001-01-05", "09:00"],
    ]);
    assert.strictEqual(told(always).length, 1);
  });
});
