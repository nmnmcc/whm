/**
 * When the staff work, and what becomes of a stretch of time if only that
 * counts. An answer within four hours, asked for on a Friday evening, is due on
 * Monday.
 */
import { Array, DateTime, Duration, Option, Schema, Struct } from "effect";

import { addDays, CalendarDate, daysUntil, ofInstant, weekday } from "./CalendarDate.ts";
import { ClockTime } from "./ClockTime.ts";
import { expects, fitting } from "./Problem.ts";
import { TranslatedLine } from "./Translated.ts";

/** From when until when on one day. Until `00:00` it goes on to the end of the day. */
export const Shift = Schema.Struct({ from: ClockTime, until: ClockTime }).check(
  fitting("until", "end_after_start", ({ from, until }) => until > from || until === "00:00"),
);
export type Shift = typeof Shift.Type;

const shift = Schema.NullOr(Shift);

const minuteOf = (clock: ClockTime): number => Date.parse(`1970-01-01T${clock}:00Z`) / 60_000;

/** How long a shift takes. */
export const lengthOf = ({ from, until }: Shift): Duration.Duration =>
  Duration.minutes((until === "00:00" ? 24 * 60 : minuteOf(until)) - minuteOf(from));

/** The hours of each day of the week. Without any, nobody works then. */
export const WorkWeek = Schema.Struct({
  monday: shift,
  tuesday: shift,
  wednesday: shift,
  thursday: shift,
  friday: shift,
  saturday: shift,
  sunday: shift,
});
export type WorkWeek = typeof WorkWeek.Type;

/** A day on which it is not as in every week. */
export const RestDay = Schema.Struct({
  day: CalendarDate,
  name: TranslatedLine,
  /** The hours in which somebody works all the same. */
  shift,
});
export type RestDay = typeof RestDay.Type;

/** How many rest days can be known at once. */
export const mostRestDays = 400;

export const RestDays = Schema.Array(RestDay).check(
  Schema.isMaxLength(mostRestDays),
  Schema.makeFilter((days) => new Set(Array.map(days, ({ day }) => day)).size === days.length, expects("unique")),
);

/** When somebody works, on the clocks of a place. */
export interface WorkTime {
  readonly week: WorkWeek;
  readonly restDays: ReadonlyArray<RestDay>;
  readonly timeZone: DateTime.TimeZone;
}

/** The days in the order in which `weekday` counts them. */
export const daysOfWeek = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

/** A day that has the name of the first of them. */
export const someSunday = CalendarDate.make("2000-12-31");

const wholeDay: Shift = { from: ClockTime.make("00:00"), until: ClockTime.make("00:00") };

/** Around the clock, as it is until the operator says something else. */
export const always: WorkWeek = {
  monday: wholeDay,
  tuesday: wholeDay,
  wednesday: wholeDay,
  thursday: wholeDay,
  friday: wholeDay,
  saturday: wholeDay,
  sunday: wholeDay,
};

/** The hours of a day, if somebody works then. */
export const shiftOn = ({ restDays, week }: Pick<WorkTime, "restDays" | "week">, day: CalendarDate): Shift | null =>
  Option.match(
    Array.findFirst(restDays, (rest) => rest.day === day),
    {
      onNone: () => {
        const name = daysOfWeek[weekday(day)];
        return name === undefined ? null : week[name];
      },
      onSome: (rest) => rest.shift,
    },
  );

type Days = Pick<WorkTime, "restDays" | "week">;

/** Whether a day counts as one on which somebody works. Where nobody ever does, every day counts. */
const isWorked = (time: Days, day: CalendarDate): boolean =>
  shiftOn(time, day) !== null || Array.every(Struct.keys(time.week), (name) => time.week[name] === null);

/**
 * The day that is so many working days after another one. Without any it is that day itself, or the next one on which
 * somebody works.
 *
 * **Example** (Two working days from a Friday)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { CalendarDate } from "#domain/CalendarDate";
 * import { always, workday } from "#domain/WorkTime";
 *
 * const time = { week: { ...always, saturday: null, sunday: null }, restDays: [] };
 *
 * deepStrictEqual(workday(time, CalendarDate.make("2026-03-06"), 2), "2026-03-10");
 * deepStrictEqual(workday(time, CalendarDate.make("2026-03-07"), 0), "2026-03-09");
 * ```
 */
export const workday = (time: Days, from: CalendarDate, days: number): CalendarDate => {
  const next = addDays(from, 1);
  if (!isWorked(time, from)) return workday(time, next, days);
  return days === 0 ? from : workday(time, next, days - 1);
};

/** How many working days lie between two days, as `workday` counts them. There is none between a day and an earlier one. */
export const workdaysUntil = (time: Days, from: CalendarDate, until: CalendarDate): number => {
  const days = Array.makeBy(Math.max(daysUntil(from, until) + 1, 1), (after) => addDays(from, after));
  return Math.max(Array.filter(days, (day) => isWorked(time, day)).length - 1, 0);
};

/** The hours of a day in milliseconds since 1970. */
const spanOn = (
  time: WorkTime,
  day: CalendarDate,
): Option.Option<{ readonly from: number; readonly until: number }> => {
  const { timeZone } = time;
  const at = (date: CalendarDate, clock: string) =>
    Option.map(
      DateTime.makeZoned(`${date}T${clock}:00`, { timeZone, adjustForTimeZone: true }),
      DateTime.toEpochMillis,
    );
  return Option.flatMap(Option.fromNullOr(shiftOn(time, day)), ({ from, until }) =>
    Option.all({ from: at(day, from), until: at(until === "00:00" ? addDays(day, 1) : day, until) }),
  );
};

const dayOf = ({ timeZone }: WorkTime, moment: DateTime.Utc) => ofInstant(DateTime.setZone(moment, timeZone));

/** No answer is waited for so long. Where nobody ever works, nothing is ever due. */
const mostDays = 3 * 366;

/**
 * The moment at which so much working time has passed since another moment.
 *
 * **Example** (Four hours from a Friday evening)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { DateTime, Duration, Option } from "effect";
 *
 * import { ClockTime } from "#domain/ClockTime";
 * import { after, always } from "#domain/WorkTime";
 *
 * const shift = { from: ClockTime.make("09:00"), until: ClockTime.make("18:00") };
 * const week = { ...always, friday: shift, saturday: null, sunday: null, monday: shift };
 * const asked = DateTime.makeUnsafe("2026-03-06T17:00:00Z");
 *
 * const due = after({ week, restDays: [], timeZone: DateTime.zoneMakeOffset(0) }, asked, Duration.hours(4));
 *
 * deepStrictEqual(Option.map(due, DateTime.formatIso), Option.some("2026-03-09T12:00:00.000Z"));
 * ```
 */
export const after = (time: WorkTime, moment: DateTime.Utc, worked: Duration.Duration): Option.Option<DateTime.Utc> => {
  const start = DateTime.toEpochMillis(moment);
  const from = (day: CalendarDate, left: number, days: number): Option.Option<DateTime.Utc> => {
    if (days === 0) return Option.none();
    const span = Option.getOrElse(spanOn(time, day), () => ({ from: start, until: start }));
    const begin = Math.max(span.from, start);
    const room = Math.max(span.until - begin, 0);
    return room > 0 && left <= room
      ? Option.some(DateTime.makeUnsafe(begin + left))
      : from(addDays(day, 1), left - room, days - 1);
  };
  return from(dayOf(time, moment), Duration.toMillis(worked), mostDays);
};

/** The moment since which so much working time has passed until another moment. */
export const before = (
  time: WorkTime,
  moment: DateTime.Utc,
  worked: Duration.Duration,
): Option.Option<DateTime.Utc> => {
  const end = DateTime.toEpochMillis(moment);
  const from = (day: CalendarDate, left: number, days: number): Option.Option<DateTime.Utc> => {
    if (days === 0) return Option.none();
    const span = Option.getOrElse(spanOn(time, day), () => ({ from: end, until: end }));
    const last = Math.min(span.until, end);
    const room = Math.max(last - span.from, 0);
    return room > 0 && left <= room
      ? Option.some(DateTime.makeUnsafe(last - left))
      : from(addDays(day, -1), left - room, days - 1);
  };
  return from(dayOf(time, moment), Duration.toMillis(worked), mostDays);
};
