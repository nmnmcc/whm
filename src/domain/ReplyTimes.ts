/** Until when tickets are to be answered, who is reminded of it, and when somebody is there to do it. */
import { Array, Schema } from "effect";

import { AdminId, DepartmentId } from "./Ids.ts";
import { expects } from "./Problem.ts";
import { TranslatedLine } from "./Translated.ts";
import type { Priority } from "./Vocabulary.ts";
import { RestDays, WorkWeek } from "./WorkTime.ts";

/** A year of minutes, which is the longest that can be said. */
const longest = 525_600;

const within = Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: longest })));

/**
 * Within how many minutes of working time an answer is due: the first one by how urgent the ticket is, and `next` each
 * one after that. Without a number, nothing is due.
 */
export const ReplyTargets = Schema.Struct({ high: within, medium: within, low: within, next: within });
export type ReplyTargets = typeof ReplyTargets.Type;

export const noTargets: ReplyTargets = { high: null, medium: null, low: null, next: null };

/** Within how many minutes an answer is due. What a department leaves open is as it is for all. */
export const targetOf = (
  department: ReplyTargets,
  usual: ReplyTargets,
  { isFirst, priority }: { readonly isFirst: boolean; readonly priority: Priority },
): number | null => {
  const which = isFirst ? priority : "next";
  return department[which] ?? usual[which];
};

/**
 * Who is reminded: whoever takes care of the ticket, or its department if nobody does; everybody in its department; or
 * one person.
 */
export const ReminderReader = Schema.TaggedUnion({ Assignee: {}, Department: {}, Admin: { adminId: AdminId } });
export type ReminderReader = typeof ReminderReader.Type;

export const ReplyReminder = Schema.Struct({
  /** How many minutes of working time after an answer was due. Before that, the number is negative. */
  minutes: Schema.Int.check(Schema.isBetween({ minimum: -longest, maximum: longest })),
  reader: ReminderReader,
});
export type ReplyReminder = typeof ReplyReminder.Type;

const rules = {
  week: WorkWeek,
  restDays: RestDays,
  /** What holds where a department says nothing else. */
  targets: ReplyTargets,
  /** Whether customers see until when they get an answer. */
  showsTargets: Schema.Boolean,
  /** Whether customers and visitors see when somebody is there. */
  showsHours: Schema.Boolean,
};

const reminders = Schema.Array(ReplyReminder).check(Schema.isMaxLength(20), Schema.isUnique());

export const ReplyTimesInput = Schema.Struct({
  ...rules,
  /** The departments for which something else holds. */
  departments: Schema.Array(Schema.Struct({ id: DepartmentId, targets: ReplyTargets })).check(
    Schema.makeFilter(
      (departments) => new Set(Array.map(departments, ({ id }) => id)).size === departments.length,
      expects("unique"),
    ),
  ),
  reminders,
});
export type ReplyTimesInput = typeof ReplyTimesInput.Type;

/** Over how many days answers are counted. */
export const countedDays = 30;

/** How many answers were due in the last 30 days, and how many of them came in time. */
export const Kept = Schema.Struct({ inTime: Schema.Int, all: Schema.Int });
export type Kept = typeof Kept.Type;

export const ReplyTimesView = Schema.Struct({
  ...rules,
  /** On whose clocks the hours are. It is the time zone of the operator. */
  timeZone: Schema.String,
  kept: Kept,
  departments: Schema.Array(
    Schema.Struct({ id: DepartmentId, name: TranslatedLine, targets: ReplyTargets, kept: Kept }),
  ),
  reminders,
});
export type ReplyTimesView = typeof ReplyTimesView.Type;

/** How many days ahead customers are told of rest days. */
export const daysAhead = 60;

/** When somebody is there to answer. */
export const SupportHours = Schema.Struct({
  week: WorkWeek,
  /** The days of the next two months on which it is not as in every week. */
  restDays: RestDays,
  timeZone: Schema.String,
});
export type SupportHours = typeof SupportHours.Type;
