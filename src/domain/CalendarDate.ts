/**
 * A day of the calendar without a time zone, written `YYYY-MM-DD`.
 *
 * Billing happens on days. A day becomes an instant, and an instant a day,
 * only in the operator's time zone, through `today` and `ofInstant`. Days in
 * this form compare as text.
 */
import { DateTime, Effect, Option, Order, Schema } from "effect";

import { expects } from "./Problem.ts";

const day = /^\d{4}-\d{2}-\d{2}$/;

const exists = (text: string): boolean =>
  day.test(text) &&
  Option.match(DateTime.make(`${text}T00:00:00Z`), {
    onNone: () => false,
    onSome: (instant) => DateTime.formatIsoDateUtc(instant) === text,
  });

export const CalendarDate = Schema.String.check(Schema.makeFilter(exists, expects("date"))).pipe(
  Schema.brand("CalendarDate"),
);
export type CalendarDate = typeof CalendarDate.Type;

const midnight = (self: CalendarDate): DateTime.Utc => DateTime.makeUnsafe(`${self}T00:00:00Z`);
const fromMidnight = (instant: DateTime.Utc): CalendarDate => CalendarDate.make(DateTime.formatIsoDateUtc(instant));

/** The day an instant falls on in its own time zone. */
export const ofInstant = (instant: DateTime.Zoned): CalendarDate => CalendarDate.make(DateTime.formatIsoDate(instant));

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
 */
export const addMonths = (self: CalendarDate, months: number, anchor: number): CalendarDate => {
  const first = DateTime.add(DateTime.startOf(midnight(self), "month"), { months });
  const last = DateTime.getPartUtc(DateTime.endOf(first, "month"), "day");
  return fromMidnight(DateTime.add(first, { days: Math.min(anchor, last) - 1 }));
};

/** The same day some years later, or 28 February if 29 February is missing then. */
export const addYears = (self: CalendarDate, years: number): CalendarDate =>
  addMonths(self, 12 * years, dayOfMonth(self));
