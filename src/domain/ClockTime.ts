/** A time on the clocks of the operator, written `HH:MM`. Times in this form compare as text. */
import { DateTime, Schema, String } from "effect";

import type { CalendarDate } from "./CalendarDate.ts";
import { expects } from "./Problem.ts";

export const ClockTime = Schema.String.check(
  Schema.isPattern(/^(?:[01]\d|2[0-3]):[0-5]\d$/, expects("clock_time")),
).pipe(Schema.brand("ClockTime"));
export type ClockTime = typeof ClockTime.Type;

/** How many minutes of the day have passed at a time. */
export const minuteOf = (clock: ClockTime): number => Date.parse(`1970-01-01T${clock}:00Z`) / 60_000;

/** The moment at which the clocks of a place show a time. Of one that they leave out in spring, it is as much later. */
export const momentAt = (day: CalendarDate, clock: ClockTime, timeZone: DateTime.TimeZone): DateTime.Zoned =>
  DateTime.makeZonedUnsafe(`${day}T${clock}:00`, { timeZone, adjustForTimeZone: true });

/** What the clocks show at a moment. */
export const clockOf = (at: DateTime.Zoned): ClockTime =>
  ClockTime.make(String.slice(11, 16)(DateTime.formatIsoOffset(at)));

/** The time at which so many minutes of the day have passed. */
export const atMinute = (minute: number): ClockTime =>
  ClockTime.make(String.slice(11, 16)(DateTime.formatIso(DateTime.makeUnsafe(minute * 60_000))));
