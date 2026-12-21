/** The calendar of the staff: what is due on each day, and events of their own. */
import { DateTime, Option, Predicate, Schema, Struct } from "effect";

import { addDays, addMonths, CalendarDate, dayOfMonth, daysUntil, isAfter, isBefore } from "./CalendarDate.ts";
import { AdminId, CalendarEventId, DomainId, ServiceAddonId, TodoId } from "./Ids.ts";
import type { Permission } from "./Permission.ts";
import { expects, fitting } from "./Problem.ts";
import { CustomerName, ServiceName } from "./Reference.ts";
import { HostName, Line, Notes } from "./Text.ts";
import { TodoStatus } from "./Todos.ts";
import { TranslatedLine } from "./Translated.ts";
import { DomainStatus, ServiceStatus } from "./Vocabulary.ts";

/** A time on the clocks of the operator, written `HH:MM`. Times in this form compare as text. */
export const ClockTime = Schema.String.check(
  Schema.isPattern(/^(?:[01]\d|2[0-3]):[0-5]\d$/, expects("clock_time")),
).pipe(Schema.brand("ClockTime"));
export type ClockTime = typeof ClockTime.Type;

export const Repetition = Schema.Literals(["daily", "weekly", "fortnightly", "monthly", "quarterly", "yearly"]);
export type Repetition = typeof Repetition.Type;

/** How long it takes until something comes again. */
const distances: Readonly<Record<Repetition, { readonly days: number } | { readonly months: number }>> = {
  daily: { days: 1 },
  weekly: { days: 7 },
  fortnightly: { days: 14 },
  monthly: { months: 1 },
  quarterly: { months: 3 },
  yearly: { months: 12 },
};

export const CalendarEventInput = Schema.Struct({
  title: Line,
  text: Notes,
  startsOn: CalendarDate,
  /** The last day, which is the first one for most events. */
  endsOn: CalendarDate,
  /** Without a time, it takes the whole day. */
  startsAt: Schema.NullOr(ClockTime),
  endsAt: Schema.NullOr(ClockTime),
  repeats: Schema.NullOr(Repetition),
  /** The last day on which it can begin again. */
  until: Schema.NullOr(CalendarDate),
}).check(
  fitting("endsOn", "end_after_start", ({ endsOn, startsOn }) => !isBefore(endsOn, startsOn)),
  fitting(
    "endsAt",
    "end_after_start",
    ({ endsAt, endsOn, startsAt, startsOn }) =>
      endsAt === null || (startsAt !== null && (endsOn !== startsOn || endsAt > startsAt)),
  ),
  fitting("until", "end_after_start", ({ startsOn, until }) => until === null || !isBefore(until, startsOn)),
);
export type CalendarEventInput = typeof CalendarEventInput.Type;

/** The number of the month that a day is in, counted through all years. */
const monthOf = (day: CalendarDate) => {
  const { month, year } = DateTime.toPartsUtc(DateTime.makeUnsafe(`${day}T00:00:00Z`));
  return 12 * year + month;
};

type Course = Pick<CalendarEventInput, "endsOn" | "repeats" | "startsOn" | "until">;

/** The last time that something has begun by a day. */
const lastBeginning = ({ repeats, startsOn, until }: Course, day: CalendarDate): CalendarDate => {
  const latest = until !== null && isBefore(until, day) ? until : day;
  const distance = repeats === null ? undefined : distances[repeats];
  if (distance === undefined || isBefore(latest, startsOn)) return startsOn;
  if (Predicate.hasProperty(distance, "days")) {
    const passed = daysUntil(startsOn, latest);
    return addDays(startsOn, passed - (passed % distance.days));
  }
  const passed = monthOf(latest) - monthOf(startsOn);
  const months = passed - (passed % distance.months);
  const beginning = addMonths(startsOn, months, dayOfMonth(startsOn));
  return isAfter(beginning, latest) ? addMonths(startsOn, months - distance.months, dayOfMonth(startsOn)) : beginning;
};

/**
 * The first and the last day of an event as it takes place on a day, or
 * nothing if it does not. Whatever begins on the 31st begins on the last day
 * of shorter months.
 *
 * **Example** (The end of each month)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { Option } from "effect";
 *
 * import { occurrence } from "#domain/Calendar";
 * import { CalendarDate } from "#domain/CalendarDate";
 *
 * const startsOn = CalendarDate.make("2026-01-31");
 * const closing = { startsOn, endsOn: startsOn, repeats: "monthly", until: null } as const;
 * const february = CalendarDate.make("2026-02-28");
 *
 * deepStrictEqual(occurrence(closing, february), Option.some({ startsOn: february, endsOn: february }));
 * deepStrictEqual(occurrence(closing, CalendarDate.make("2026-03-28")), Option.none());
 * ```
 */
export const occurrence = (
  course: Course,
  day: CalendarDate,
): Option.Option<Pick<CalendarEventInput, "endsOn" | "startsOn">> => {
  const startsOn = lastBeginning(course, day);
  const endsOn = addDays(startsOn, daysUntil(course.startsOn, course.endsOn));
  return isAfter(startsOn, day) || isBefore(endsOn, day) ? Option.none() : Option.some({ startsOn, endsOn });
};

export const CalendarEventView = Schema.Struct({ ...CalendarEventInput.fields, id: CalendarEventId });
export type CalendarEventView = typeof CalendarEventView.Type;

/** Something that a day of the calendar has. */
export const CalendarEntry = Schema.TaggedUnion({
  Event: {
    id: CalendarEventId,
    title: Schema.String,
    /** The days of this time, if it comes again. */
    ...Struct.pick(CalendarEventInput.fields, ["startsOn", "startsAt", "endsOn", "endsAt"]),
  },
  Todo: {
    id: TodoId,
    title: Schema.String,
    status: TodoStatus,
    assignee: Schema.NullOr(Schema.Struct({ id: AdminId, name: Schema.String })),
  },
  /** A service whose next period begins. */
  Service: { service: ServiceName, status: ServiceStatus, customer: CustomerName },
  Addon: {
    id: ServiceAddonId,
    name: TranslatedLine,
    status: ServiceStatus,
    service: ServiceName,
    customer: CustomerName,
  },
  Domain: { id: DomainId, name: HostName, status: DomainStatus, customer: CustomerName },
});
export type CalendarEntry = typeof CalendarEntry.Type;
export const EntryKind = Schema.Literals(Struct.keys(CalendarEntry.cases));
export type EntryKind = typeof EntryKind.Type;

/** What somebody must be allowed to see so that the calendar has it for them. */
export const needsOfEntry: Readonly<Record<EntryKind, Permission | "any">> = {
  Event: "any",
  Todo: "any",
  Service: "services",
  Addon: "services",
  Domain: "services",
};

/** Six weeks, which is the most that a month needs. */
const longest = 42;

export const CalendarWindow = Schema.Struct({
  from: CalendarDate,
  to: CalendarDate,
  kind: Schema.optionalKey(EntryKind),
  /** How many of each kind a day names at most. All are counted. */
  each: Schema.optionalKey(
    Schema.FiniteFromString.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 200 })),
  ),
}).check(
  fitting("to", "end_after_start", ({ from, to }) => !isBefore(to, from)),
  fitting("to", "six_weeks", ({ from, to }) => daysUntil(from, to) < longest),
);
export type CalendarWindow = typeof CalendarWindow.Type;

/** What is of one kind on one day. */
export const DayEntries = Schema.Struct({
  day: CalendarDate,
  kind: EntryKind,
  count: Schema.Int,
  entries: Schema.Array(CalendarEntry),
});
export type DayEntries = typeof DayEntries.Type;
