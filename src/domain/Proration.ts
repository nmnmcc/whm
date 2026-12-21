/** What a part of a period costs. Days are charged alike, whatever their month. */
import { Array, Option } from "effect";

import * as Amount from "./Amount.ts";
import * as CalendarDate from "./CalendarDate.ts";
import * as Cycle from "./Cycle.ts";

/** The share of `price` that pays for the days of `period` since `from`. */
export const since = (price: Amount.Amount, period: Cycle.Period, from: CalendarDate.CalendarDate): Amount.Amount => {
  const left = CalendarDate.daysUntil(CalendarDate.max(from, period.start), period.end);
  return left <= 0 ? Amount.zero : Amount.scale(price, left, Cycle.daysOf(period));
};

/** The share of `price` that pays for the days of `period` before `to`. */
export const before = (price: Amount.Amount, period: Cycle.Period, to: CalendarDate.CalendarDate): Amount.Amount =>
  Amount.subtract(price, since(price, period, to));

/**
 * The days from `due` until a later day that is wanted instead, at `price` for
 * each cycle. That day is at most one cycle away.
 */
export const until = (
  price: Amount.Amount,
  cycle: Cycle.Cycle,
  due: CalendarDate.CalendarDate,
  anchor: number,
  day: CalendarDate.CalendarDate,
): Option.Option<Part> =>
  Cycle.next(cycle, due, anchor).pipe(
    Option.filter((end) => CalendarDate.isAfter(day, due) && !CalendarDate.isAfter(day, end)),
    Option.map((end) => ({
      amount: Amount.scale(price, CalendarDate.daysUntil(due, day), Cycle.daysOf({ start: due, end })),
      period: { start: due, end: day },
    })),
  );

/**
 * What the time from `today` to `due` costs at `price` for each cycle. It is
 * several cycles long if renewals were paid in advance.
 */
export const remaining = (
  price: Amount.Amount,
  cycle: Cycle.Recurring,
  due: CalendarDate.CalendarDate,
  anchor: number,
  today: CalendarDate.CalendarDate,
): Amount.Amount =>
  Amount.sumAll(
    Array.unfold(due, (end) => {
      if (!CalendarDate.isAfter(end, today)) return Option.none();
      const start = CalendarDate.addMonths(end, -Cycle.monthsOf(cycle), anchor);
      return Option.some([since(price, { start, end }, today), start]);
    }),
  );

/** A period, and what it costs. */
export interface Part {
  readonly amount: Amount.Amount;
  readonly period: Cycle.Period;
}

/**
 * The first period of something billed to everyone on the same day of the
 * month. It lasts until that day and costs its share of the full cycle that
 * ends then. If it has fewer than `chargeNext` days, the cycle that follows is
 * charged with it, so that nobody gets two invoices within a week.
 *
 * **Example** (Billed on the first, begun on 21 June)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { Amount } from "#domain/Amount";
 * import { CalendarDate } from "#domain/CalendarDate";
 * import { first } from "#domain/Proration";
 *
 * const start = CalendarDate.make("2026-06-21");
 *
 * // Ten of the thirty days of June.
 * deepStrictEqual(first(Amount.make(900), "monthly", start, 1, 7), {
 *   amount: 300,
 *   period: { start: "2026-06-21", end: "2026-07-01" },
 * });
 * ```
 */
export const first = (
  price: Amount.Amount,
  cycle: Cycle.Recurring,
  start: CalendarDate.CalendarDate,
  billingDay: number,
  chargeNext: number,
): Part => {
  const months = Cycle.monthsOf(cycle);
  const after = (day: CalendarDate.CalendarDate) => CalendarDate.addMonths(day, months, billingDay);
  const thisMonth = CalendarDate.addMonths(start, 0, billingDay);
  if (thisMonth === start) return { amount: price, period: { start, end: after(start) } };
  const next = CalendarDate.isBefore(thisMonth, start) ? CalendarDate.addMonths(start, 1, billingDay) : thisMonth;
  const share = since(price, { start: CalendarDate.addMonths(next, -months, billingDay), end: next }, start);
  return CalendarDate.daysUntil(start, next) < chargeNext
    ? { amount: Amount.sum(share, price), period: { start, end: after(next) } }
    : { amount: share, period: { start, end: next } };
};
