import { assert, describe, it } from "@effect/vitest";
import { Array, DateTime, Duration, Option } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { ClockTime } from "#domain/ClockTime";
import {
  after,
  always,
  before,
  lengthOf,
  workday,
  workdaysUntil,
  type WorkTime,
  type WorkWeek,
} from "#domain/WorkTime";

const shift = { from: ClockTime.make("09:00"), until: ClockTime.make("17:00") };
const never = null;
const weekdays: WorkWeek = {
  monday: shift,
  tuesday: shift,
  wednesday: shift,
  thursday: shift,
  friday: shift,
  saturday: never,
  sunday: never,
};

const berlin: WorkTime = { week: weekdays, restDays: [], timeZone: DateTime.zoneMakeNamedUnsafe("Europe/Berlin") };

const on = (moment: string) => DateTime.makeUnsafe(moment);
const later = (time: WorkTime, moment: string, hours: number) =>
  Option.getOrNull(Option.map(after(time, on(moment), Duration.hours(hours)), DateTime.formatIso));
const earlier = (time: WorkTime, moment: string, hours: number) =>
  Option.getOrNull(Option.map(before(time, on(moment), Duration.hours(hours)), DateTime.formatIso));

describe("Working time", () => {
  it("passes only while somebody is there", () => {
    // From 16:00 on a Thursday, one hour is left of that day.
    assert.strictEqual(later(berlin, "2026-01-08T15:00:00Z", 1), "2026-01-08T16:00:00.000Z");
    assert.strictEqual(later(berlin, "2026-01-08T15:00:00Z", 2), "2026-01-09T09:00:00.000Z");
    // Over a weekend, and from outside the hours.
    assert.strictEqual(later(berlin, "2026-01-09T15:00:00Z", 10), "2026-01-13T09:00:00.000Z");
    assert.strictEqual(later(berlin, "2026-01-10T03:00:00Z", 1), "2026-01-12T09:00:00.000Z");
  });

  it("goes back in the same way", () => {
    assert.strictEqual(earlier(berlin, "2026-01-13T09:00:00Z", 10), "2026-01-09T15:00:00.000Z");
    // While nobody is there, it is as late as when they left.
    assert.strictEqual(earlier(berlin, "2026-01-10T12:00:00Z", 0), "2026-01-09T16:00:00.000Z");
    assert.strictEqual(earlier(berlin, "2026-01-09T12:00:00Z", 0), "2026-01-09T12:00:00.000Z");
  });

  it("follows the clocks of the place when they are changed", () => {
    // Clocks went forward on 29 March 2026, so that Monday begins an hour earlier in the world.
    assert.strictEqual(later(berlin, "2026-03-27T15:00:00Z", 2), "2026-03-30T08:00:00.000Z");
    const night = { ...berlin, week: always };
    // That Sunday has 23 hours, and the one on which they go back has 25.
    assert.strictEqual(later(night, "2026-03-28T23:00:00Z", 24), "2026-03-29T23:00:00.000Z");
    assert.strictEqual(later(night, "2026-10-24T22:00:00Z", 25), "2026-10-25T23:00:00.000Z");
  });

  it("leaves out rest days, or has other hours on them", () => {
    const restDays = [
      { day: CalendarDate.make("2026-01-12"), name: { en: "Stocktaking" }, shift: never },
      {
        day: CalendarDate.make("2026-01-13"),
        name: { en: "Half a day" },
        shift: { ...shift, until: ClockTime.make("10:00") },
      },
    ];
    assert.strictEqual(later({ ...berlin, restDays }, "2026-01-09T15:00:00Z", 3), "2026-01-14T09:00:00.000Z");
  });

  it("is as long as from its beginning to its end, which may be that of the day", () => {
    const ends = Array.map(["09:30", "17:00", "00:00"], (end) => ClockTime.make(end));
    assert.deepStrictEqual(
      Array.map(ends, (until) => Duration.toMinutes(lengthOf({ ...shift, until }))),
      [30, 480, 900],
    );
  });

  it("never passes where nobody ever works", () => {
    const week = { ...weekdays, monday: never, tuesday: never, wednesday: never, thursday: never, friday: never };
    assert.isNull(later({ ...berlin, week }, "2026-01-08T15:00:00Z", 1));
    assert.isNull(earlier({ ...berlin, week }, "2026-01-08T15:00:00Z", 1));
  });
});

describe("Working days", () => {
  const restDays = [{ day: CalendarDate.make("2026-12-25"), name: { en: "Christmas" }, shift: never }];
  const time = { week: weekdays, restDays };
  const wednesday = CalendarDate.make("2026-12-23");

  it("leave out the days on which nobody works", () => {
    assert.deepStrictEqual(
      Array.map([0, 1, 2, 4], (days) => workday(time, wednesday, days)),
      ["2026-12-23", "2026-12-24", "2026-12-28", "2026-12-30"],
    );
  });

  const until = (day: string) => workdaysUntil(time, wednesday, CalendarDate.make(day));

  it("are as many until a day as lead to it", () => {
    assert.deepStrictEqual(Array.map(["2026-12-23", "2026-12-28", "2026-12-30"], until), [0, 2, 4]);
    // What is due on a rest day is due with the day of work before it, and nothing before the start.
    assert.deepStrictEqual(Array.map(["2026-12-27", "2026-12-01"], until), [1, 0]);
  });

  it("are all days where nobody ever works", () => {
    const week = { ...weekdays, monday: never, tuesday: never, wednesday: never, thursday: never, friday: never };
    assert.strictEqual(workday({ week, restDays: [] }, wednesday, 3), "2026-12-26");
  });
});
