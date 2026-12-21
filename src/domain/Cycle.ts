/** How often something is billed, and the periods that follow from it. */
import { Option, Schema } from "effect";

import * as CalendarDate from "./CalendarDate.ts";
import { fitting } from "./Problem.ts";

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

/** The day of the month that periods keep to from `day` on: `anchor`, unless `day` was moved away from it. */
export const anchorFrom = (day: CalendarDate.CalendarDate, anchor: number): number =>
  CalendarDate.addMonths(day, 0, anchor) === day ? anchor : CalendarDate.dayOfMonth(day);

/** The due date that follows `due`; nothing follows if the cycle does not recur. */
export const next = (
  cycle: Cycle,
  due: CalendarDate.CalendarDate,
  anchor: number,
): Option.Option<CalendarDate.CalendarDate> =>
  isRecurring(cycle) ? Option.some(CalendarDate.addMonths(due, months[cycle], anchorFrom(due, anchor))) : Option.none();

/** The day on which so many periods are over that follow each other from `start`. */
export const after = (
  cycle: Recurring,
  start: CalendarDate.CalendarDate,
  periods: number,
  anchor: number,
): CalendarDate.CalendarDate => CalendarDate.addMonths(start, months[cycle] * periods, anchor);

/** The days from `start` up to, but without, `end`. */
export const Period = Schema.Struct({ start: CalendarDate.CalendarDate, end: CalendarDate.CalendarDate }).check(
  fitting("end", "end_after_start", ({ start, end }) => CalendarDate.isBefore(start, end)),
);
export type Period = typeof Period.Type;

export const daysOf = (period: Period): number => CalendarDate.daysUntil(period.start, period.end);
