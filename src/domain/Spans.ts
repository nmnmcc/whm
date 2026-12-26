/** The periods that people ask about, and the one before each, with which it is compared. */
import { Schema, String } from "effect";

import { addDays, addMonths, CalendarDate, dayOfMonth, daysUntil, max, min, type Month } from "./CalendarDate.ts";

/** From the first day to the last, both included. */
export const Span = Schema.Struct({ from: CalendarDate, until: CalendarDate });
export type Span = typeof Span.Type;

/** The days that someone asks about. Without the first of them, it is the last twelve months, unless a call says otherwise. */
export const SpanFilter = Schema.Struct({
  from: Schema.optionalKey(CalendarDate),
  until: Schema.optionalKey(CalendarDate),
});
export type SpanFilter = typeof SpanFilter.Type;

/** Years and months as one number, to count the months between two days. */
const monthOf = (day: CalendarDate): number =>
  12 * Number(String.slice(0, 4)(day)) + Number(String.slice(5, 7)(day)) - 1;

/**
 * The last month that is over, or the last quarter of a year with 3 months.
 *
 * **Example** (The quarter before the running one)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { CalendarDate } from "#domain/CalendarDate";
 * import { lastOver } from "#domain/Spans";
 *
 * deepStrictEqual(lastOver(3, CalendarDate.make("2026-02-10")), { from: "2025-10-01", until: "2025-12-31" });
 * ```
 */
export const lastOver = (months: number, today: CalendarDate): Span => {
  const running = addMonths(today, -(monthOf(today) % months), 1);
  return { from: addMonths(running, -months, 1), until: addDays(running, -1) };
};

export const SpanName = Schema.Literals(["this_month", "last_month", "this_quarter", "this_year", "twelve_months"]);
export type SpanName = typeof SpanName.Type;

/** The usual ones, as they are today. */
export const usualSpans = (today: CalendarDate): Readonly<Record<SpanName, Span>> => {
  const month = monthOf(today);
  const since = (months: number): Span => ({ from: addMonths(today, -months, 1), until: today });
  return {
    this_month: since(0),
    last_month: lastOver(1, today),
    this_quarter: since(month % 3),
    this_year: since(month % 12),
    twelve_months: since(11),
  };
};

/** All days of a month. */
export const spanOfMonth = (month: Month): Span => {
  const from = CalendarDate.make(`${month}-01`);
  return { from, until: addDays(addMonths(from, 1, 1), -1) };
};

/** The span that was asked for, or else the usual one. Two days enclose it, whichever is named first. */
export const spanOf = (filter: SpanFilter, today: CalendarDate, usual: SpanName = "twelve_months"): Span => {
  const until = filter.until ?? today;
  const from = filter.from ?? usualSpans(until)[usual].from;
  return { from: min(from, until), until: max(from, until) };
};

/**
 * As much time just before a span. Months are compared with as many months, up
 * to the same day, because a month that has just begun has little to show.
 *
 * **Example** (The first three weeks of December)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { CalendarDate } from "#domain/CalendarDate";
 * import { before } from "#domain/Spans";
 *
 * const day = (text: string) => CalendarDate.make(text);
 *
 * deepStrictEqual(before({ from: day("2026-12-01"), until: day("2026-12-21") }), {
 *   from: "2026-11-01",
 *   until: "2026-11-21",
 * });
 * ```
 */
export const before = ({ from, until }: Span): Span => {
  const end = addDays(from, -1);
  if (dayOfMonth(from) !== 1) return { from: addDays(from, -daysUntil(from, until) - 1), until: end };
  const months = monthOf(until) - monthOf(from) + 1;
  const isWhole = dayOfMonth(addDays(until, 1)) === 1;
  return { from: addMonths(from, -months, 1), until: isWhole ? end : addMonths(until, -months, dayOfMonth(until)) };
};
