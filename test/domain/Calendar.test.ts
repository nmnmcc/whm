import { assert, describe, it } from "@effect/vitest";
import { Array, Option, Schema } from "effect";

import { CalendarEventInput, CalendarWindow, occurrence, type Repetition } from "#domain/Calendar";
import { addDays, CalendarDate } from "#domain/CalendarDate";

const day = (text: string) => CalendarDate.make(text);

/** The days from one to another on which something takes place. */
const daysOf = (
  course: { startsOn: string; endsOn?: string; repeats?: Repetition; until?: string },
  from: string,
  length: number,
) => {
  const { endsOn, repeats = null, startsOn, until } = course;
  const whole = {
    startsOn: day(startsOn),
    endsOn: day(endsOn ?? startsOn),
    repeats,
    until: until === undefined ? null : day(until),
  };
  return Array.filter(
    Array.makeBy(length, (index) => addDays(day(from), index)),
    (one) => Option.isSome(occurrence(whole, one)),
  );
};

const isEvent = Schema.is(CalendarEventInput);
const isRight = (values: Partial<typeof CalendarEventInput.Encoded>) =>
  isEvent({
    title: "Meeting",
    text: "",
    startsOn: "2026-01-05",
    endsOn: "2026-01-05",
    startsAt: null,
    endsAt: null,
    repeats: null,
    until: null,
    ...values,
  });

describe("An event", () => {
  it("takes place on all its days, and not beside them", () => {
    assert.deepStrictEqual(daysOf({ startsOn: "2026-02-27", endsOn: "2026-03-01" }, "2026-02-20", 20), [
      "2026-02-27",
      "2026-02-28",
      "2026-03-01",
    ]);
  });

  it("comes again until its last day", () => {
    assert.deepStrictEqual(
      daysOf({ startsOn: "2026-01-05", repeats: "weekly", until: "2026-01-20" }, "2026-01-01", 42),
      ["2026-01-05", "2026-01-12", "2026-01-19"],
    );
    assert.deepStrictEqual(daysOf({ startsOn: "2026-01-05", repeats: "fortnightly" }, "2030-07-01", 28), [
      "2030-07-01",
      "2030-07-15",
    ]);
    // What has begun by the last day still takes place on all its days.
    assert.deepStrictEqual(
      daysOf(
        { startsOn: "2026-01-05", endsOn: "2026-01-07", repeats: "weekly", until: "2026-01-12" },
        "2026-01-11",
        20,
      ),
      ["2026-01-12", "2026-01-13", "2026-01-14"],
    );
  });

  it("at the end of a month stays there", () => {
    assert.deepStrictEqual(daysOf({ startsOn: "2025-12-31", repeats: "monthly" }, "2026-02-20", 42), [
      "2026-02-28",
      "2026-03-31",
    ]);
    assert.deepStrictEqual(daysOf({ startsOn: "2025-11-30", repeats: "quarterly" }, "2026-02-20", 42), ["2026-02-28"]);
    assert.deepStrictEqual(daysOf({ startsOn: "2024-02-29", repeats: "yearly" }, "2027-02-15", 42), ["2027-02-28"]);
    assert.deepStrictEqual(daysOf({ startsOn: "2024-02-29", repeats: "yearly" }, "2028-02-15", 42), ["2028-02-29"]);
  });

  it("is on from the year before over New Year", () => {
    assert.deepStrictEqual(
      daysOf({ startsOn: "2024-12-30", endsOn: "2025-01-02", repeats: "yearly" }, "2026-01-01", 10),
      ["2026-01-01", "2026-01-02"],
    );
  });

  it("ends after its beginning", () => {
    assert.isTrue(isRight({}));
    assert.isTrue(isRight({ startsAt: "09:00" }));
    assert.isTrue(isRight({ startsAt: "09:00", endsAt: "10:30" }));
    assert.isTrue(isRight({ startsAt: "22:00", endsOn: "2026-01-06", endsAt: "02:00" }));
    assert.isFalse(isRight({ startsAt: "10:30", endsAt: "09:00" }));
    assert.isFalse(isRight({ endsAt: "09:00" }));
    assert.isFalse(isRight({ startsAt: "24:00" }));
    assert.isFalse(isRight({ endsOn: "2026-01-04" }));
    assert.isFalse(isRight({ repeats: "daily", until: "2026-01-04" }));
  });

  it("is shown for six weeks at most", () => {
    const isWindow = Schema.is(CalendarWindow);
    assert.isTrue(isWindow({ from: "2026-01-01", to: "2026-02-11" }));
    assert.isFalse(isWindow({ from: "2026-01-01", to: "2026-02-12" }));
    assert.isFalse(isWindow({ from: "2026-01-02", to: "2026-01-01" }));
  });
});
