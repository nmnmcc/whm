import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Schema } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { areDistinct, isAnew, preview, Series, write } from "#domain/Numbering";

const day = CalendarDate.make("2026-03-09");
const series = (format: string, restarts: Series["restarts"] = "never") => ({ format, restarts });

const shown = (wanted: Series, next: number) =>
  Array.map(preview(wanted, { day, next }), ({ day: on, isTaken, number }) => [on, number, isTaken]);

const isAccepted = (input: typeof Series.Encoded) => Option.isSome(Schema.decodeOption(Series)(input));

describe("Numbers of documents", () => {
  it("are written with the parts of the day that the format names", () => {
    assert.strictEqual(write(series("INV-{NUMBER}"), 7, day), "INV-7");
    assert.strictEqual(write(series("{YEAR}/{MONTH}/{NUMBER}"), 12, day), "2026/03/12");
    assert.strictEqual(write(series("{NUMBER}.{DAY}"), 1000, day), "1000.09");
  });

  it("begin anew only when a year or month has passed, if at all", () => {
    const next = CalendarDate.make("2026-04-01");
    const later = CalendarDate.make("2027-03-09");
    assert.isFalse(isAnew(series("{NUMBER}"), day, later));
    assert.isFalse(isAnew(series("{YEAR}-{NUMBER}", "yearly"), day, next));
    assert.isTrue(isAnew(series("{YEAR}-{NUMBER}", "yearly"), day, later));
    assert.isTrue(isAnew(series("{YEAR}{MONTH}-{NUMBER}", "monthly"), day, next));
    assert.isTrue(isAnew(series("{YEAR}{MONTH}-{NUMBER}", "monthly"), day, later));
    assert.isFalse(isAnew(series("{YEAR}{MONTH}-{NUMBER}", "monthly"), day, day));
  });

  it("have a format that gives none twice", () => {
    for (const format of ["INV", "{NUMBER}{NUMBER}", "{NUMBER}-{WEEK}", "{NUMBER", "{year}-{NUMBER}", ""]) {
      assert.isFalse(isAccepted(series(format)), format);
    }
    assert.isFalse(isAccepted(series("INV-{NUMBER}", "yearly")));
    assert.isFalse(isAccepted(series("{YEAR}-{NUMBER}", "monthly")));
    assert.isTrue(isAccepted(series("{YEAR}-{NUMBER}", "yearly")));
    assert.isTrue(isAccepted(series("{YEAR}-{MONTH}-{NUMBER}", "monthly")));
  });

  it("are shown as they go on over the turn of the year, with those that are there twice", () => {
    assert.deepStrictEqual(shown(series("INV-{NUMBER}"), 7), [
      ["2026-12-31", "INV-7", false],
      ["2027-01-01", "INV-8", false],
      ["2028-01-01", "INV-9", false],
    ]);
    // The month is another one by then.
    assert.deepStrictEqual(shown(series("{YEAR}{MONTH}-{NUMBER}", "monthly"), 7), [
      ["2026-12-31", "202612-1", false],
      ["2027-01-01", "202701-1", false],
      ["2028-01-01", "202801-1", false],
    ]);
    assert.deepStrictEqual(shown(series("{NUMBER}", "yearly"), 7), [
      ["2026-12-31", "7", false],
      ["2027-01-01", "1", false],
      ["2028-01-01", "1", true],
    ]);
  });

  it("tell the kinds of documents apart", () => {
    assert.isTrue(areDistinct([series("A{NUMBER}"), series("B{NUMBER}"), null, null]));
    assert.isFalse(areDistinct([series("A{NUMBER}"), null, series("A{NUMBER}", "never")]));
  });
});
