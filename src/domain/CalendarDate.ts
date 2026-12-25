/**
 * A day of the calendar without a time zone, written `YYYY-MM-DD`.
 *
 * Billing happens on days. A day becomes an instant, and an instant a day,
 * only in the operator's time zone, through `today` and `ofInstant`. Days in
 * this form compare as text.
 */
import { DateTime, Effect, MutableHashMap, Number, Option, Order, pipe, Schema, String } from "effect";

import { expects } from "./Problem.ts";

const day = /^\d{4}-\d{2}-\d{2}$/;

const exists = (text: string): boolean =>
  day.test(text) &&
  Option.exists(DateTime.make(`${text}T00:00:00Z`), (instant) => DateTime.formatIsoDateUtc(instant) === text);

export const CalendarDate = Schema.String.check(Schema.makeFilter(exists, expects("date"))).pipe(
  Schema.brand("CalendarDate"),
);
export type CalendarDate = typeof CalendarDate.Type;

/** The day in the form in which calendars on pages have it: its midnight, whatever the time zone. */
export const midnight = (self: CalendarDate): DateTime.Utc => DateTime.makeUnsafe(`${self}T00:00:00Z`);
export const fromMidnight = (instant: DateTime.Utc): CalendarDate =>
  CalendarDate.make(DateTime.formatIsoDateUtc(instant));

/** The day that was last asked for in each time zone, with when it begins and ends. It takes long to find out. */
const found = MutableHashMap.empty<
  string,
  { readonly date: CalendarDate; readonly from: number; readonly to: number }
>();

/** The day an instant falls on in its own time zone. */
export const ofInstant = (instant: DateTime.Zoned): CalendarDate => {
  const zone = DateTime.zoneToString(instant.zone);
  const millis = DateTime.toEpochMillis(instant);
  return pipe(
    MutableHashMap.get(found, zone),
    Option.filter(({ from, to }) => Number.between(millis, { minimum: from, maximum: to })),
    Option.map(({ date }) => date),
    Option.getOrElse(() => {
      const date = CalendarDate.make(DateTime.formatIsoDate(instant));
      const from = DateTime.toEpochMillis(DateTime.startOf(instant, "day"));
      MutableHashMap.set(found, zone, { date, from, to: DateTime.toEpochMillis(DateTime.endOf(instant, "day")) });
      return date;
    }),
  );
};

/** The current day in the operator's time zone. */
export const today: Effect.Effect<CalendarDate, never, DateTime.CurrentTimeZone> = Effect.map(
  DateTime.nowInCurrentZone,
  ofInstant,
);

const byDate: Order.Order<CalendarDate> = Order.String;
export const isBefore = Order.isLessThan(byDate);
export const isAfter = Order.isGreaterThan(byDate);
export const min = Order.min(byDate);
export const max = Order.max(byDate);

export const dayOfMonth = (self: CalendarDate): number => DateTime.getPartUtc(midnight(self), "day");

export const addDays = (self: CalendarDate, days: number): CalendarDate =>
  fromMidnight(DateTime.add(midnight(self), { days }));

/** The number of days from `self` to `that`, negative if `that` is earlier. */
export const daysUntil = (self: CalendarDate, that: CalendarDate): number =>
  (DateTime.toEpochMillis(midnight(that)) - DateTime.toEpochMillis(midnight(self))) / 86_400_000;

/**
 * `self` some months later, on the day `anchor` of the month or on the last
 * day of a month that has no such day. An anniversary of 31 January thus
 * recurs on 28 February and 31 March and never drifts to the 28th.
 *
 * **Example** (A service that began on the 31st)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { addMonths, CalendarDate } from "#domain/CalendarDate";
 *
 * const begun = CalendarDate.make("2026-01-31");
 * const february = addMonths(begun, 1, 31);
 *
 * deepStrictEqual(february, "2026-02-28");
 * deepStrictEqual(addMonths(february, 1, 31), "2026-03-31");
 * ```
 */
export const addMonths = (self: CalendarDate, months: number, anchor: number): CalendarDate => {
  const first = DateTime.add(DateTime.startOf(midnight(self), "month"), { months });
  const last = DateTime.getPartUtc(DateTime.endOf(first, "month"), "day");
  return fromMidnight(DateTime.add(first, { days: Math.min(anchor, last) - 1 }));
};

/** The day of the week, from 0 for Sunday to 6 for Saturday. */
export const weekday = (self: CalendarDate): number => DateTime.getPartUtc(midnight(self), "weekDay");

/** The day with which the week of a day begins, where weeks begin with the day `first`, as `weekday` counts them. */
export const startOfWeek = (self: CalendarDate, first: number): CalendarDate =>
  addDays(self, -((weekday(self) + 7 - first) % 7));

/** The first of its month. */
export const startOfMonth = (self: CalendarDate): CalendarDate => addMonths(self, 0, 1);

/** The first day of its quarter. */
export const startOfQuarter = (self: CalendarDate): CalendarDate =>
  addMonths(self, -((DateTime.getPartUtc(midnight(self), "month") - 1) % 3), 1);

/** A year alone, as addresses have it. */
export const Year = Schema.String.check(Schema.isPattern(/^[12]\d{3}$/, expects("year")));

/** A month of a year, as addresses have it: `2026-11`. */
export const Month = Schema.String.check(Schema.isPattern(/^[12]\d{3}-(?:0[1-9]|1[0-2])$/));
export type Month = typeof Month.Type;

/** The month that a day is in. */
export const monthOf = (self: CalendarDate): Month => String.slice(0, 7)(self);

export const yearOf = (self: CalendarDate): typeof Year.Type => String.slice(0, 4)(self);

/** The first of January. */
export const startOfYear = (self: CalendarDate): CalendarDate => fromMidnight(DateTime.startOf(midnight(self), "year"));

/** The same day some years later, or 28 February if 29 February is missing then. */
export const addYears = (self: CalendarDate, years: number): CalendarDate =>
  addMonths(self, 12 * years, dayOfMonth(self));
