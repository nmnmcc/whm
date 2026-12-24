/**
 * What happens to an invoice that nobody pays, day by day, until it is paid or left alone. The daily work and whoever
 * tells what it will do ask here for the same days.
 */
import { Array, Option, Order, Predicate, Schema, Struct } from "effect";

import { addDays, CalendarDate } from "./CalendarDate.ts";
import type { Renewed, Settings } from "./Settings.ts";

/** What wsctl does by itself, or what happens to that which an invoice is for. */
export const PursuitStep = Schema.Literals([
  "charge",
  "reminder",
  "notice",
  "late_fee",
  "suspension",
  "termination",
  "cancellation",
  "expiry",
]);
export type PursuitStep = typeof PursuitStep.Type;

/** What comes next, and on which day if nobody pays before. */
export const Pursuit = Schema.Struct({ step: PursuitStep, on: CalendarDate });
export type Pursuit = typeof Pursuit.Type;

/** The same with what everything begins with. */
export const FlowStep = Schema.Literals(["invoice", ...PursuitStep.literals]);
export type FlowStep = typeof FlowStep.Type;

/** A step, and how many days after the one on which the invoice is due. Of those before it the number is negative. */
export interface FlowDay {
  readonly step: FlowStep;
  readonly day: number;
}

/** The rules that say what happens on which day. */
export type FlowRules = Pick<
  Settings,
  | "chargeAgain"
  | "chargeDaysBefore"
  | "domainsDueBefore"
  | "invoiceDaysBefore"
  | "lateFee"
  | "overdueNoticeDays"
  | "remindDaysBefore"
  | "suspendAfter"
  | "terminateAfter"
>;

/** The days around the one on which it is due. Processors count declined tries. */
export const chargedOn = ({ chargeAgain, chargeDaysBefore }: Pick<Settings, "chargeAgain" | "chargeDaysBefore">) => [
  -chargeDaysBefore,
  ...(chargeAgain === null
    ? []
    : Array.makeBy(chargeAgain.times, (index) => (index + 1) * chargeAgain.every - chargeDaysBefore)),
];

/** The first day on which something is late for so many days. On the day itself nothing is. */
const lateOn = (days: number): number => Math.max(1, days);

const at = (step: FlowStep, ...days: ReadonlyArray<number | null>): ReadonlyArray<FlowDay> =>
  Array.map(Array.filter(days, Predicate.isNotNull), (day) => ({ step, day }));

const lateAt = (step: FlowStep, days: number | null) => at(step, days === null ? null : lateOn(days));

/** What happens to a renewal that nobody pays, by the days around the one on which it is due. */
export const flowOf = (rules: FlowRules, what: Renewed): ReadonlyArray<FlowDay> => {
  const days = [
    ...at("invoice", -rules.invoiceDaysBefore[what]),
    ...at("reminder", rules.remindDaysBefore === null ? null : -rules.remindDaysBefore),
    ...at("charge", ...chargedOn(rules)),
    ...at("notice", ...rules.overdueNoticeDays),
    ...lateAt("late_fee", rules.lateFee === null ? null : rules.lateFee.after),
    // A domain is not suspended. It ends some days after it should have been paid.
    ...(what === "domains"
      ? at("expiry", rules.domainsDueBefore)
      : [...lateAt("suspension", rules.suspendAfter), ...lateAt("termination", rules.terminateAfter)]),
  ];
  return Array.sortWith(days, Struct.get("day"), Order.Number);
};

const daysFrom = (dueOn: CalendarDate, offsets: ReadonlyArray<number>): ReadonlyArray<CalendarDate> =>
  Array.map(Array.sort(offsets, Order.Number), (offset) => addDays(dueOn, offset));

/** The days on which an invoice is charged. */
export const chargeDays = (
  dueOn: CalendarDate,
  rules: Pick<Settings, "chargeAgain" | "chargeDaysBefore">,
): ReadonlyArray<CalendarDate> => daysFrom(dueOn, chargedOn(rules));

/** The days on which its customer is told of it: once before it is due, and then as long as it is late. */
export const noticeDays = (
  dueOn: CalendarDate,
  { overdueNoticeDays, remindDaysBefore }: Pick<Settings, "overdueNoticeDays" | "remindDaysBefore">,
): ReadonlyArray<CalendarDate> =>
  daysFrom(dueOn, [...(remindDaysBefore === null ? [] : [-remindDaysBefore]), ...overdueNoticeDays]);

/** How many of the days have come. */
export const reachedBy = (days: ReadonlyArray<CalendarDate>, today: CalendarDate): number =>
  Array.countBy(days, (day) => day <= today);

/** The first of the days that has not had its turn, after so many that had. */
export const following = (days: ReadonlyArray<CalendarDate>, had: number): CalendarDate | null =>
  Option.getOrNull(Array.get(days, had));

/** The same for the day since which it is late. */
export const lateBy = (since: CalendarDate, days: number): CalendarDate => addDays(since, lateOn(days));

/** The day on which an order is cancelled whose invoice nobody pays, if the operator wants that. */
export const givenUpOn = (
  dueOn: CalendarDate,
  { cancelOrdersAfter }: Pick<Settings, "cancelOrdersAfter">,
): CalendarDate | null => (cancelOrdersAfter === null ? null : addDays(dueOn, cancelOrdersAfter));

/** What is set down of an invoice that another system has pursued until today, so that nothing is said or done twice. */
export const pursuedUntil = (today: CalendarDate, dueOn: CalendarDate, settings: Settings) => ({
  remindersSent: reachedBy(noticeDays(dueOn, settings), today),
  overdueNotices: reachedBy(daysFrom(dueOn, settings.overdueNoticeDays), today),
  chargesTried: reachedBy(chargeDays(dueOn, settings), today),
  lateFeeAdded: settings.lateFee !== null && lateBy(dueOn, settings.lateFee.after) <= today,
});
