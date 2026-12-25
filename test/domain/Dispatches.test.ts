import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, Option, Schema } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { DispatchInput, lastTime, nextTime, type Period, type Rhythm, spanFor } from "#domain/Dispatches";

const at = (text: string) => DateTime.makeZonedUnsafe(text, { timeZone: "Europe/Berlin" });

const input = {
  reports: ["income"],
  exports: [],
  rhythm: { _tag: "Daily" },
  hour: 8,
  period: "yesterday",
  withFiles: true,
  colleagues: [],
  addresses: ["office@example.com"],
} as const satisfies typeof DispatchInput.Encoded;

/** The day and hour in Berlin before and after a moment there. */
const around = (rhythm: Rhythm, now: string) =>
  Array.map([lastTime, nextTime], (time) =>
    Option.getOrThrow(Option.map(time({ rhythm, hour: 8 }, at(now)), DateTime.formatIsoZoned)),
  );

const daysOf = (period: Period, day: string) => {
  const { from, until } = spanFor(period, CalendarDate.make(day));
  return `${from}/${until}`;
};

const isTaken = (values: Partial<typeof DispatchInput.Encoded>) =>
  Option.isSome(Schema.decodeOption(DispatchInput)({ ...input, ...values }));

describe("The times of what goes out regularly", () => {
  it("are on the days of the rhythm, the last one until now and the next one after it", () => {
    // Christmas in 2026 is a Friday.
    assert.deepStrictEqual(around({ _tag: "Daily" }, "2026-12-25T07:00:00Z"), [
      "2026-12-25T08:00:00.000+01:00[Europe/Berlin]",
      "2026-12-26T08:00:00.000+01:00[Europe/Berlin]",
    ]);
    assert.deepStrictEqual(around({ _tag: "Weekly", weekday: 7 }, "2026-12-25T06:59:00Z"), [
      "2026-12-20T08:00:00.000+01:00[Europe/Berlin]",
      "2026-12-27T08:00:00.000+01:00[Europe/Berlin]",
    ]);
    assert.deepStrictEqual(around({ _tag: "Monthly", day: 28 }, "2026-02-28T06:59:00Z"), [
      "2026-01-28T08:00:00.000+01:00[Europe/Berlin]",
      "2026-02-28T08:00:00.000+01:00[Europe/Berlin]",
    ]);
    assert.deepStrictEqual(around({ _tag: "Quarterly" }, "2026-08-31T12:00:00Z"), [
      "2026-07-01T08:00:00.000+02:00[Europe/Berlin]",
      "2026-10-01T08:00:00.000+02:00[Europe/Berlin]",
    ]);
  });

  it("stay at the same hour when the clocks are changed", () => {
    assert.deepStrictEqual(around({ _tag: "Daily" }, "2026-03-28T12:00:00Z"), [
      "2026-03-28T08:00:00.000+01:00[Europe/Berlin]",
      "2026-03-29T08:00:00.000+02:00[Europe/Berlin]",
    ]);
  });
});

describe("The days that reports are about", () => {
  it("are over when they go out on the first of a month, except those that are not over yet", () => {
    assert.strictEqual(daysOf("yesterday", "2027-01-01"), "2026-12-31/2026-12-31");
    assert.strictEqual(daysOf("seven_days", "2027-01-04"), "2026-12-28/2027-01-03");
    assert.strictEqual(daysOf("last_month", "2027-01-01"), "2026-12-01/2026-12-31");
    assert.strictEqual(daysOf("last_quarter", "2027-01-01"), "2026-10-01/2026-12-31");
    assert.strictEqual(daysOf("last_quarter", "2026-12-31"), "2026-07-01/2026-09-30");
    assert.strictEqual(daysOf("this_year", "2026-12-25"), "2026-01-01/2026-12-25");
  });
});

describe("What goes out regularly", () => {
  it("has something in it and goes to somebody", () => {
    assert.isTrue(isTaken({}));
    assert.isFalse(isTaken({ reports: [] }));
    assert.isFalse(isTaken({ addresses: [] }));
    assert.isFalse(isTaken({ rhythm: { _tag: "Monthly", day: 31 } }), "not every month has such a day");
  });
});
