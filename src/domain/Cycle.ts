/** How often something is billed, and the periods that follow from it. */
import { Option, Schema } from "effect";

import * as CalendarDate from "./CalendarDate.ts";

const months = { monthly: 1, quarterly: 3, semiannually: 6, annually: 12, biennially: 24, triennially: 36 } as const;

export const Recurring = Schema.Literals([
  "monthly",
  "quarterly",
  "semiannually",
  "annually",
  "biennially",
  "triennially",
]);
export type Recurring = typeof Recurring.Type;

export const Cycle = Schema.Literals(["free", "onetime", ...Recurring.literals]);
export type Cycle = typeof Cycle.Type;

export const isRecurring = Schema.is(Recurring);

export const monthsOf = (cycle: Recurring): number => months[cycle];

/** The due date that follows `due`; nothing follows if the cycle does not recur. */
export const next = (
  cycle: Cycle,
  due: CalendarDate.CalendarDate,
  anchor: number,
): Option.Option<CalendarDate.CalendarDate> =>
  isRecurring(cycle) ? Option.some(CalendarDate.addMonths(due, months[cycle], anchor)) : Option.none();

/** The days from `start` up to, but without, `end`. */
export const Period = Schema.Struct({ start: CalendarDate.CalendarDate, end: CalendarDate.CalendarDate }).check(
  Schema.makeFilter(({ start, end }) => CalendarDate.isBefore(start, end), { expected: "a period of at least a day" }),
);
export type Period = typeof Period.Type;

export const daysOf = (period: Period): number => CalendarDate.daysUntil(period.start, period.end);

/** The first and the last day, as invoices show them. */
export const formatPeriod = (period: Period): string => `${period.start} – ${CalendarDate.addDays(period.end, -1)}`;
