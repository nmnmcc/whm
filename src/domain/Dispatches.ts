/** Reports and exports that go out by themselves as a mail again and again, and whom they go to. */
import { Array, DateTime, type Option, pipe, Schema } from "effect";

import {
  addDays,
  addMonths,
  type CalendarDate,
  dayOfMonth,
  ofInstant,
  startOfQuarter,
  weekday,
} from "./CalendarDate.ts";
import { ExportKind, neededFor } from "./Exports.ts";
import { AdminId, DispatchId, ExportId } from "./Ids.ts";
import type { Permission } from "./Permission.ts";
import { fitting } from "./Problem.ts";
import { ReportName } from "./Reports.ts";
import { type Span, SpanName, usualSpans } from "./Spans.ts";
import { Email } from "./Text.ts";

/** On which days something goes out. */
export const Rhythm = Schema.TaggedUnion({
  Daily: {},
  /** From Monday, which is 1, to Sunday. */
  Weekly: { weekday: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 7 })) },
  /** A day that every month has. */
  Monthly: { day: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 28 })) },
  /** On the first day of January, April, July and October. */
  Quarterly: {},
});
export type Rhythm = typeof Rhythm.Type;

const isMeant = (rhythm: Rhythm, day: CalendarDate): boolean =>
  Rhythm.match(rhythm, {
    Daily: () => true,
    Weekly: (chosen) => weekday(day) === chosen.weekday % 7,
    Monthly: (chosen) => dayOfMonth(day) === chosen.day,
    Quarterly: () => startOfQuarter(day) === day,
  });

/** No rhythm pauses for longer than a quarter. */
const longest = 92;

/** When something goes out: on the days of a rhythm at an hour of the day where the operator is. */
export const Timing = Schema.Struct({
  rhythm: Rhythm,
  hour: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 })),
});
export type Timing = typeof Timing.Type;

/** Its times from today on, one after the other, or back from today. */
const times = ({ hour, rhythm }: Timing, now: DateTime.Zoned, step: 1 | -1): ReadonlyArray<DateTime.Zoned> => {
  const today = DateTime.setParts(now, { hour, minute: 0, second: 0, millisecond: 0 });
  return pipe(
    Array.makeBy(longest + 1, (days) => DateTime.add(today, { days: step * days })),
    Array.filter((time) => isMeant(rhythm, ofInstant(time))),
  );
};

/**
 * The next time at which something goes out.
 *
 * **Example** (On the first day of each month, asked on Christmas)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { DateTime, Option } from "effect";
 *
 * import { nextTime } from "#domain/Dispatches";
 *
 * const now = DateTime.makeZonedUnsafe("2026-12-25T12:00:00Z", { timeZone: "Europe/Berlin" });
 * const next = nextTime({ rhythm: { _tag: "Monthly", day: 1 }, hour: 8 }, now);
 *
 * deepStrictEqual(Option.map(next, DateTime.formatIso), Option.some("2027-01-01T07:00:00.000Z"));
 * ```
 */
export const nextTime = (timing: Timing, now: DateTime.Zoned): Option.Option<DateTime.Zoned> =>
  Array.findFirst(times(timing, now, 1), DateTime.isGreaterThan(now));

/** The last time at which something was to go out. */
export const lastTime = (timing: Timing, now: DateTime.Zoned): Option.Option<DateTime.Zoned> =>
  Array.findFirst(times(timing, now, -1), DateTime.isLessThanOrEqualTo(now));

/** The days that reports tell about, counted from the day on which they go out. What is about the present needs none. */
export const Period = Schema.Literals(["yesterday", "seven_days", "last_quarter", ...SpanName.literals]);
export type Period = typeof Period.Type;

export const spanFor = (period: Period, day: CalendarDate): Span => {
  const end = addDays(day, -1);
  const quarter = startOfQuarter(day);
  return {
    yesterday: { from: end, until: end },
    seven_days: { from: addDays(day, -7), until: end },
    last_quarter: { from: addMonths(quarter, -3, 1), until: addDays(quarter, -1) },
    ...usualSpans(day),
  }[period];
};

/** What the reports are usually about that go out in a rhythm: the time since the last of them. */
export const periodOf = Rhythm.match({
  Daily: (): Period => "yesterday",
  Weekly: (): Period => "seven_days",
  Monthly: (): Period => "last_month",
  Quarterly: (): Period => "last_quarter",
});

/** So many addresses besides those of the staff get one. */
export const mostAddresses = 20;

export const DispatchInput = Schema.Struct({
  reports: Schema.Array(ReportName).check(Schema.isUnique()),
  exports: Schema.Array(ExportId).check(Schema.isUnique()),
  ...Timing.fields,
  period: Period,
  /** Whether each report comes as a CSV file as well. An export always does, as it is nothing else. */
  withFiles: Schema.Boolean,
  /** Those of the staff who get it, at the address that they have then. */
  colleagues: Schema.Array(AdminId).check(Schema.isUnique()),
  /** Others who get it. They need no account. */
  addresses: Schema.Array(Email).check(Schema.isUnique(), Schema.isMaxLength(mostAddresses)),
}).check(
  fitting("reports", "some_report", ({ exports, reports }) => reports.length + exports.length > 0),
  fitting("addresses", "some_recipient", ({ addresses, colleagues }) => addresses.length + colleagues.length > 0),
);
export type DispatchInput = typeof DispatchInput.Type;

export const DispatchView = Schema.Struct({
  id: DispatchId,
  reports: DispatchInput.fields.reports,
  exports: Schema.Array(Schema.Struct({ id: ExportId, name: Schema.String, kind: ExportKind })),
  ...Timing.fields,
  period: Period,
  withFiles: Schema.Boolean,
  colleagues: Schema.Array(
    Schema.Struct({
      id: AdminId,
      name: Schema.String,
      /** Whether they get it: they still work here, and their role lets them see everything that is in it. */
      isReached: Schema.Boolean,
    }),
  ),
  addresses: Schema.Array(Email),
  enabled: Schema.Boolean,
  /** When it went out the last time. */
  sentAt: Schema.NullOr(Schema.DateTimeUtc),
  /** When it goes out next, unless it is paused. */
  nextAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type DispatchView = typeof DispatchView.Type;

/** Somebody of the staff who can be named as a recipient. */
export const DispatchRecipient = Schema.Struct({ id: AdminId, name: Schema.String });
export type DispatchRecipient = typeof DispatchRecipient.Type;

/** What somebody must be allowed to see to have it, or to say who has it. */
export const needsOf = ({
  exports,
  reports,
}: {
  readonly reports: ReadonlyArray<ReportName>;
  readonly exports: ReadonlyArray<{ readonly kind: ExportKind }>;
}): ReadonlyArray<Permission> => [
  ...Array.map(reports, (name): Permission => `reports.${name}`),
  ...Array.map(exports, ({ kind }) => neededFor[kind]),
];
