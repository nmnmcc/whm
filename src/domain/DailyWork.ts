/** What the daily work does, when it does it, and what it has done. */
import { Array, Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { DailyEntryId, DailyRunId, DomainId } from "./Ids.ts";
import { Page } from "./Page.ts";
import { CustomerName, InvoiceName, OrderName, ServiceName } from "./Reference.ts";
import { HostName } from "./Text.ts";
import { Trouble } from "./Trouble.ts";
import { DomainStatus, ServiceStatus } from "./Vocabulary.ts";

/** Each thing that is done, in this order. What is raised first can be charged on the same day. */
export const DailyTask = Schema.Literals([
  "tax_rates",
  "exchange_rates",
  "costs",
  "settlements",
  "reprice",
  "price_change",
  "change_plan",
  "merge",
  "meter",
  "invoice",
  "lapse",
  "charge",
  "tell_charge",
  "warn_card",
  "forget_card",
  "remind",
  "remind_quote",
  "late_fee",
  "give_up",
  "remind_last_day",
  "end",
  "last_day",
  "resume",
  "suspend",
  "terminate",
  "withdraw",
  "expire",
  "extra_end",
  "notice",
  "renew",
  "findings",
  "look",
  "free_names",
  "rest",
  "tax_ids",
  "usage",
  "compare",
  "test",
  "check_files",
  "announce_work",
  "follow_up",
  "affiliate_month",
  "statement",
  "figures",
  "delete",
  "close",
  "erase",
  "sweep",
  "move",
  "backup",
]);
export type DailyTask = typeof DailyTask.Type;

/**
 * Those that take something from customers. They can wait for staff if there is more to do for them than the operator
 * finds usual, as after a mistake in a rule or an outage of a payment provider.
 */
export const LimitedTask = DailyTask.pick(["give_up", "suspend", "terminate", "withdraw", "erase"]);
export type LimitedTask = typeof LimitedTask.Type;
export const isLimited = Schema.is(LimitedTask);

/** Some tasks, in whatever order. They are done in that of the daily work. */
export const SomeTasks = Schema.NonEmptyArray(DailyTask).check(Schema.isUnique());

/** Those of some tasks, or all of them, in the order in which they are done. */
export const inOrder = (tasks: ReadonlyArray<DailyTask> | null): ReadonlyArray<DailyTask> =>
  tasks === null ? DailyTask.literals : Array.filter(DailyTask.literals, (task) => Array.contains(tasks, task));

/** What has to be done at once. */
export const DailyOrder = Schema.Struct({
  /** Only these tasks, or all of the daily work with `null`. */
  tasks: Schema.NullOr(SomeTasks),
});
export type DailyOrder = typeof DailyOrder.Type;

/** Why the daily work was done. */
export const DailyCause = Schema.TaggedUnion({
  /** Its hour had come. */
  Hour: {},
  /** An administrator wanted it. */
  Staff: {
    /** Missing once they are not there any more. */
    name: Schema.NullOr(Schema.String),
    /** What the API key is called with which a program asked for them. */
    program: Schema.NullOr(Schema.String),
  },
  /** Whoever runs wsctl wanted it, on the command line. */
  Command: {},
});
export type DailyCause = typeof DailyCause.Type;

/**
 * How far it is. If wsctl is stopped, it is broken off. It goes on by itself then, unless it was begun on the command
 * line.
 */
export const DailyProgress = Schema.Literals(["waiting", "under_way", "broken_off", "over"]);
export type DailyProgress = typeof DailyProgress.Type;

/** The daily work as it was done one time, all of it or some tasks. */
export const DailyRun = Schema.Struct({
  id: DailyRunId,
  /** The day whose work it is. */
  day: CalendarDate,
  /** The tasks that were asked for, or `null` if it is all of the daily work. */
  tasks: Schema.NullOr(SomeTasks),
  cause: DailyCause,
  orderedAt: Schema.DateTimeUtc,
  progress: DailyProgress,
  /** When it began the last time, or `null` if it waits for that. */
  beganAt: Schema.NullOr(Schema.DateTimeUtc),
  /** When it ended the last time. What has failed is tried again, so it may end more than once. */
  endedAt: Schema.NullOr(Schema.DateTimeUtc),
  /** For how many things something was done. */
  done: Schema.Int,
  /** For how many it could not be done. */
  failed: Schema.Int,
});
export type DailyRun = typeof DailyRun.Type;

/** How a task went. */
export const DailyCount = Schema.Struct({
  task: DailyTask,
  done: Schema.Int,
  failed: Schema.Int,
  /** For how many it was to be done, if that was more than it may do by itself. Then it waits until staff have it done. */
  heldBack: Schema.NullOr(Schema.Int),
  /** How long it took, in milliseconds. */
  took: Schema.DurationFromMillis,
});
export type DailyCount = typeof DailyCount.Type;

/** What something was done for, as it is now. */
export const DailySubject = Schema.TaggedUnion({
  Customer: { customer: CustomerName },
  Invoice: { invoice: InvoiceName, customer: CustomerName },
  Order: { order: OrderName, customer: CustomerName },
  Service: { service: ServiceName, status: ServiceStatus, customer: CustomerName },
  Domain: { id: DomainId, name: HostName, status: DomainStatus, customer: CustomerName },
});
export type DailySubject = typeof DailySubject.Type;

export const DailyEntry = Schema.Struct({
  id: DailyEntryId,
  task: DailyTask,
  /** Missing if it was not even found out what there is to do. */
  subject: Schema.NullOr(DailySubject),
  /** Why it was not done. */
  trouble: Schema.NullOr(Trouble),
  /** What became of that since, or `null` if it was done then or nobody has tried again. */
  later: Schema.NullOr(
    Schema.Struct({
      /** How often it was tried after that. */
      tries: Schema.Int,
      /** When the last of them was begun, and why. */
      lastAt: Schema.DateTimeUtc,
      cause: DailyCause,
      isDone: Schema.Boolean,
    }),
  ),
});
export type DailyEntry = typeof DailyEntry.Type;

/** One time that the daily work was done, in numbers. */
export const DailySummary = Schema.Struct({
  run: DailyRun,
  /** The tasks that were done, in their order, also those for which there was nothing to do. */
  counts: Schema.Array(DailyCount),
});
export type DailySummary = typeof DailySummary.Type;

/** The same with all that came of it. */
export const DailyReport = Schema.Struct({
  ...DailySummary.fields,
  /** For what something was done or could not be. What is done for many at once is only counted. */
  entries: Page(DailyEntry),
});
export type DailyReport = typeof DailyReport.Type;

/** One of the last days, and how the daily work went then. */
export const DailyDay = Schema.Struct({
  day: CalendarDate,
  /** The last time that all of it was done, or `null` if it was not. */
  run: Schema.NullOr(
    Schema.Struct({
      id: DailyRunId,
      progress: DailyProgress,
      failed: Schema.Int,
      /** How many tasks wait for staff. */
      heldBack: Schema.Int,
    }),
  ),
});
export type DailyDay = typeof DailyDay.Type;

/** What a task has done lately. */
export const DailyTaskHistory = Schema.Struct({
  /** For how much it was done in each of the last weeks, the oldest first. The last ends today. */
  weeks: Schema.Array(Schema.Struct({ from: CalendarDate, done: Schema.Int })),
  /** The records for which it did something the last times, the latest first. */
  entries: Schema.Array(Schema.Struct({ ...DailyEntry.fields, runId: DailyRunId, day: CalendarDate })),
});
export type DailyTaskHistory = typeof DailyTaskHistory.Type;

/** What a task would be done for if it began now. */
export const DailyDue = Schema.Struct({
  task: DailyTask,
  count: Schema.Int,
  /** The first of them. What is done for many at once is only counted. */
  subjects: Schema.Array(DailySubject),
});
export type DailyDue = typeof DailyDue.Type;

/** What several tasks would be done for if they began now, in their order. */
export const DailyForecast = Schema.Struct({ due: Schema.Array(DailyDue) });

/** When the daily work has ended the last time, and whether it should have ended again since. */
export const DailyState = Schema.Struct({ endedAt: Schema.NullOr(Schema.DateTimeUtc), isLate: Schema.Boolean });

export const DailyFilter = Schema.Struct({ before: Schema.optionalKey(DailyRunId) });
export type DailyFilter = typeof DailyFilter.Type;

export const DailyEntryFilter = Schema.Struct({
  task: Schema.optionalKey(DailyTask),
  /** Without this, what was done is listed too. */
  only: Schema.optionalKey(Schema.Literal("failed")),
  before: Schema.optionalKey(DailyEntryId),
});
export type DailyEntryFilter = typeof DailyEntryFilter.Type;
