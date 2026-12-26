/** The calendar of the staff: their events, what has to be done on each day, and what is done by itself. */
import { DateTime, Option, Predicate, Schema } from "effect";

import { addDays, addMonths, CalendarDate, dayOfMonth, daysUntil, isAfter, isBefore } from "./CalendarDate.ts";
import { atMinute, ClockTime, minuteOf } from "./ClockTime.ts";
import { ScheduledTask } from "./DailySchedule.ts";
import { DailySubject } from "./DailyWork.ts";
import { CalendarEventId, DailyRunId, DomainId, NetworkIssueId, ServerId } from "./Ids.ts";
import type { Permission } from "./Permission.ts";
import { fitting } from "./Problem.ts";
import { CustomerName, ServiceName } from "./Reference.ts";
import { HostName, Line, Notes } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { DomainStatus, ServiceStatus } from "./Vocabulary.ts";
import { QueueEntry } from "./Workbench.ts";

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

const time = Schema.Struct({
  startsOn: CalendarDate,
  /** The last day, which is the first one for most events. */
  endsOn: CalendarDate,
  /** Without a time, it takes the whole day. */
  startsAt: Schema.NullOr(ClockTime),
  endsAt: Schema.NullOr(ClockTime),
});
type Time = typeof time.Type;

const lastDay = fitting<Time>("endsOn", "end_after_start", ({ endsOn, startsOn }) => !isBefore(endsOn, startsOn));
const lastMinute = fitting<Time>(
  "endsAt",
  "end_after_start",
  ({ endsAt, endsOn, startsAt, startsOn }) =>
    endsAt === null || (startsAt !== null && (endsOn !== startsOn || endsAt > startsAt)),
);

/** When an event takes place, on the clocks of the operator. */
export const EventTime = time.check(lastDay, lastMinute);
export type EventTime = typeof EventTime.Type;

const aDay = 24 * 60;

/**
 * An event that begins on another day or at another time, and takes as long as
 * before. One of whole days stays one.
 *
 * **Example** (From one evening to the next, past midnight)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { movedTo } from "#domain/Calendar";
 * import { CalendarDate } from "#domain/CalendarDate";
 * import { ClockTime } from "#domain/ClockTime";
 *
 * const monday = CalendarDate.make("2026-12-21");
 * const tuesday = CalendarDate.make("2026-12-22");
 * const event = {
 *   startsOn: monday,
 *   endsOn: monday,
 *   startsAt: ClockTime.make("21:00"),
 *   endsAt: ClockTime.make("22:30"),
 * };
 *
 * deepStrictEqual(movedTo(event, tuesday, ClockTime.make("23:00")), {
 *   startsOn: tuesday,
 *   endsOn: CalendarDate.make("2026-12-23"),
 *   startsAt: "23:00",
 *   endsAt: "00:30",
 * });
 * ```
 */
export const movedTo = (event: EventTime, day: CalendarDate, at: ClockTime | null): EventTime => {
  const { endsAt, endsOn, startsAt, startsOn } = event;
  const days = daysUntil(startsOn, endsOn);
  if (startsAt === null || at === null) return { ...event, startsOn: day, endsOn: addDays(day, days) };
  if (endsAt === null) return { startsOn: day, endsOn: addDays(day, days), startsAt: at, endsAt };
  const end = minuteOf(at) + days * aDay + minuteOf(endsAt) - minuteOf(startsAt);
  return { startsOn: day, endsOn: addDays(day, Math.floor(end / aDay)), startsAt: at, endsAt: atMinute(end % aDay) };
};

const event = {
  title: Line,
  text: Notes,
  ...time.fields,
  repeats: Schema.NullOr(Repetition),
  /** The last day on which it can begin again. */
  until: Schema.NullOr(CalendarDate),
  /** The server at which something is done. */
  serverId: Schema.NullOr(ServerId),
};

export const CalendarEventInput = Schema.Struct({
  ...event,
  /**
   * Whether customers read of it as planned work, and get a mail. It is an
   * issue of the network then, and no event any more, as nothing is written
   * down twice.
   */
  publish: Schema.NullOr(Schema.Struct({ isMailed: Schema.Boolean })),
}).check(
  lastDay,
  lastMinute,
  fitting("until", "end_after_start", ({ startsOn, until }) => until === null || !isBefore(until, startsOn)),
  fitting("text", "some_text", ({ publish, text }) => publish === null || /\S/.test(text)),
  fitting(
    "publish",
    "once_at_a_server",
    ({ publish, repeats, serverId }) => publish === null || (serverId !== null && repeats === null),
  ),
);
export type CalendarEventInput = typeof CalendarEventInput.Type;

/** What an event is after somebody has written it down: still one, or an issue of which customers read. */
export const PlacedEvent = Schema.TaggedUnion({ Event: { id: CalendarEventId }, Issue: { id: NetworkIssueId } });
export type PlacedEvent = typeof PlacedEvent.Type;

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

export const CalendarEventView = Schema.Struct({ ...event, id: CalendarEventId });
export type CalendarEventView = typeof CalendarEventView.Type;

/** Something that a day of the calendar has. */
export const CalendarEntry = Schema.TaggedUnion({
  Event: {
    id: CalendarEventId,
    title: Schema.String,
    text: Schema.String,
    /** The days of this time, if it comes again. */
    ...time.fields,
    repeats: Schema.Boolean,
  },
  /** Planned work of which customers read. */
  Work: { id: NetworkIssueId, title: TranslatedLine, ...time.fields },
  /** Something that waits for the staff and has to be done on this day. */
  Due: QueueEntry.fields,
  /** What the daily work does, or has done. */
  Task: {
    task: ScheduledTask,
    /** When the daily work begins, or began. */
    at: ClockTime,
    /** For how many records. */
    count: Schema.Int,
    /** The record, if it is one. */
    subject: Schema.NullOr(DailySubject),
    /** Where it is written down, once it is done. */
    runId: Schema.NullOr(DailyRunId),
  },
  /** A service whose next period begins. */
  Service: { service: ServiceName, status: ServiceStatus, customer: CustomerName },
  /** A domain whose next period begins, or that expires at its registrar. */
  Domain: { id: DomainId, name: HostName, status: DomainStatus, customer: CustomerName, isExpiry: Schema.Boolean },
});
export type CalendarEntry = typeof CalendarEntry.Type;

/**
 * What the calendar shows, each by itself: events and planned work, to-dos and
 * deadlines, the daily work, and the services and domains that are renewed or
 * expire.
 */
export const CalendarKind = Schema.Literals(["event", "due", "automatic", "renewal"]);
export type CalendarKind = typeof CalendarKind.Type;

/** What somebody must be allowed to see so that the calendar has it for them. */
export const needsOfKind: Readonly<Record<CalendarKind, Permission | "any">> = {
  event: "any",
  due: "any",
  automatic: "logs",
  renewal: "services",
};

/** How many times ahead the calendar tells what the daily work will do. The further away, the less of it comes true. */
export const foretold = 14;

/** Six weeks, which is the most that a month needs. */
const longest = 42;

export const CalendarWindow = Schema.Struct({
  from: CalendarDate,
  to: CalendarDate,
  /** Without it, everything is told. */
  kind: Schema.optionalKey(CalendarKind),
  /** How many of each kind a day names at most. All are counted, and events are all named. */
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
  kind: CalendarKind,
  count: Schema.Int,
  entries: Schema.Array(CalendarEntry),
});
export type DayEntries = typeof DayEntries.Type;

/** Whether the administrator has made an address at which calendar programs get their calendar. */
export const CalendarSharing = Schema.Struct({ isShared: Schema.Boolean });
export type CalendarSharing = typeof CalendarSharing.Type;

/** Such an address. Whoever has it reads the calendar of the administrator without signing in. */
export const CalendarAddress = Schema.Struct({ href: Schema.Redacted(Schema.String) });
export type CalendarAddress = typeof CalendarAddress.Type;
