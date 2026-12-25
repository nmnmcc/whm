/** What waits for the staff, what happened, and what went wrong. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { OnlineCustomers } from "../Accounts.ts";
import { DailyPlan, SwitchableTask } from "../DailyRules.ts";
import { Postponement, PostponementRefusals, ScheduleEntry, ScheduleFilter } from "../DailySchedule.ts";
import {
  DailyDay,
  DailyDue,
  DailyEntryFilter,
  DailyFilter,
  DailyOrder,
  DailyReport,
  DailyRun,
  DailySummary,
  DailyTask,
  DailyTaskHistory,
} from "../DailyWork.ts";
import { NotFound, Refused } from "../Errors.ts";
import { Health, StepState } from "../Health.ts";
import { DailyRunId, FailureId } from "../Ids.ts";
import {
  ActivityEntry,
  ActivityFilter,
  FailureEntry,
  FailureFilter,
  FailureView,
  HistoryFilter,
  MistakeEntry,
  MistakeFilter,
  ModuleLogEntry,
  ModuleLogFilter,
  RetryInput,
  TimelineEntry,
  TimelineFilter,
} from "../Logs.ts";
import { RecordId, RelatedKind, Watchable } from "../Matter.ts";
import { Notice, Reading } from "../Notices.ts";
import { Page } from "../Page.ts";
import { Income, Overview } from "../Reports.ts";
import { Found, Hit, Search, SearchFilter, SearchList } from "../Search.ts";
import { Present } from "../Staff.ts";
import { SystemView } from "../Systems.ts";
import { Step, Trend } from "../Trend.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const failure = { id: FailureId };

/** What happened, and what went wrong. */
export class LogsApi extends HttpApiGroup.make("logs")
  .add(
    /** What was done, by whom and when, the newest first. */
    HttpApiEndpoint.get("activities", "/activities", { query: ActivityFilter, success: Page(ActivityEntry), error }),
    /** What wsctl has asked other systems and what they have answered, the newest first. */
    HttpApiEndpoint.get("calls", "/module-calls", { query: ModuleLogFilter, success: Page(ModuleLogEntry), error }),
    /** What wsctl itself has failed at, the newest first, with the codes that people were told. */
    HttpApiEndpoint.get("mistakes", "/mistakes", { query: MistakeFilter, success: Page(MistakeEntry), error }),
    /**
     * What happened, from all logs in one list, the newest first: who did what, what other systems were asked, which
     * mails went out, and which work was given up.
     */
    HttpApiEndpoint.get("timeline", "/timeline", { query: TimelineFilter, success: Page(TimelineEntry), error }),
    /** The jobs that wsctl has given up, the newest first. */
    HttpApiEndpoint.get("failures", "/failures", { query: FailureFilter, success: Page(FailureEntry), error }),
    /** A job that wsctl has given up: each time that it was tried, what it was to do, and what was answered. */
    HttpApiEndpoint.get("failure", "/failures/:id", { params: failure, success: FailureView, error }),
    /** Does a job again that was given up. */
    HttpApiEndpoint.post("retry", "/failures/:id/retry", { params: failure, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Does all jobs again that were given up, or those that are named. */
    HttpApiEndpoint.post("retryAll", "/failures/retry", { payload: RetryInput, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Forgets a job that was given up, as it is not needed any more. */
    HttpApiEndpoint.delete("dismiss", "/failures/:id", { params: failure, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Each time that the daily work was done or ordered, all of it or some tasks, the latest first. */
    HttpApiEndpoint.get("dailyRuns", "/daily-work", { query: DailyFilter, success: Page(DailyRun), error }),
    /** All of the daily work as it was begun the last time, with how each task went, or `null` if it never was. */
    HttpApiEndpoint.get("dailyLatest", "/daily-work/latest", { success: Schema.NullOr(DailySummary), error }),
    /** The last 30 days, the oldest first, and how all of the daily work went the last time that it was done on each. */
    HttpApiEndpoint.get("dailyDays", "/daily-work/days", { success: Schema.Array(DailyDay), error }),
    /** What the daily work did one time. */
    HttpApiEndpoint.get("dailyRun", "/daily-work/:id", {
      params: { id: DailyRunId },
      query: DailyEntryFilter,
      success: DailyReport,
      error,
    }),
    /** Has the daily work done at once, all of it or some tasks, whether or not it was done today. */
    HttpApiEndpoint.post("orderDaily", "/daily-work", { payload: DailyOrder, success: DailyRunId, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /**
     * What the daily work will do for single records the next times, those first that are done first, by the rules and
     * the records as they are now. What comes of something that is still to be done, such as the reminders of an invoice
     * that is not issued yet, is not foretold.
     */
    HttpApiEndpoint.get("dailySchedule", "/daily-schedule", {
      query: ScheduleFilter,
      success: Page(ScheduleEntry),
      error,
    }),
    /**
     * Has the daily work leave some of that alone until a day, or leave out the next charge, reminder or late fee of an
     * invoice. Answers what was refused, and why. Everything else is put off. Whoever asks must be allowed to change the
     * records.
     */
    HttpApiEndpoint.post("postpone", "/daily-schedule/postpone", {
      payload: Postponement,
      success: PostponementRefusals,
      error,
    }).annotate(NeedsOfStaff, "logs"),
    /**
     * The tasks of the daily work: when each does something by the rules of the operator, for how much it will the next
     * time, how it went the last time, and when all of it begins again by itself.
     */
    HttpApiEndpoint.get("dailyTasks", "/daily-tasks", { success: DailyPlan, error }),
    /** What a task has done: for how much in each of the last 12 weeks, and the last records. */
    HttpApiEndpoint.get("dailyTask", "/daily-tasks/:task/history", {
      params: { task: DailyTask },
      success: DailyTaskHistory,
      error,
    }),
    /**
     * Switches a task on or off by the rules that decide when it does something. Switched on, it has the rules again that
     * it had the last time.
     */
    HttpApiEndpoint.put("switchTask", "/daily-tasks/:task", {
      params: { task: SwitchableTask },
      payload: Schema.Struct({ on: Schema.Boolean }),
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** What a task would be done for if it began now. Nothing is done. */
    HttpApiEndpoint.get("dailyDue", "/daily-tasks/:task", { params: { task: DailyTask }, success: DailyDue, error }),
  )
  .annotate(AreaOfStaff, "logs")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

/** What the staff want to know wherever they are: what waits, who is there, and how the business goes. */
export class OverviewApi extends HttpApiGroup.make("overview")
  .add(
    /** How much waits for somebody, and how much there is of everything. */
    HttpApiEndpoint.get("counts", "/overview", { success: Overview, error }).annotate(NeedsOfStaff, "any"),
    /** Records of any kind that have each word of what is looked for, as far as the one who asks may see them. */
    HttpApiEndpoint.get("search", "/search", { query: Search, success: Found, error }).annotate(NeedsOfStaff, "any"),
    /** The same in one list, with what fits best first, in parts, and how many records there are of each kind. */
    HttpApiEndpoint.get("searchList", "/search/list", { query: SearchFilter, success: SearchList, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** One record as the search shows it, by its kind and its ID. */
    HttpApiEndpoint.get("record", "/records/:kind/:id", {
      params: { kind: RelatedKind, id: RecordId },
      success: Hit,
      error,
    }).annotate(NeedsOfStaff, "any"),
    /**
     * What happened to a record, the newest first: who did what with it, what other systems were asked for it, which
     * mails were about it, and which work for it was given up. Whoever may not read the logs gets only what was done, as
     * far as they may see such things.
     */
    HttpApiEndpoint.get("history", "/history/:kind/:id", {
      params: { kind: RelatedKind, id: RecordId },
      query: HistoryFilter,
      success: Page(TimelineEntry),
      error,
    }).annotate(NeedsOfStaff, "any"),
    /** What the staff should look at, and what wsctl runs on. */
    HttpApiEndpoint.get("health", "/health", { success: Health, error }).annotate(NeedsOfStaff, "logs"),
    /**
     * What wsctl depends on: what takes connections at the servers, their panels, and every connection that is on, with
     * how each has answered in the last 24 hours. Whoever refuses something has answered.
     */
    HttpApiEndpoint.get("systems", "/health/systems", { success: Schema.Array(SystemView), error }).annotate(
      NeedsOfStaff,
      "logs",
    ),
    /**
     * Looks at all of them now: at the servers as every minute, and at the connections as the daily work does. Nobody
     * gets a mail or a message by it.
     */
    HttpApiEndpoint.post("checkSystems", "/health/checks", { error }).annotate(NeedsOfStaff, "settings.change"),
    /** What is done, and what is still to be done, until customers can come. */
    HttpApiEndpoint.get("firstSteps", "/first-steps", { success: Schema.Array(StepState), error }).annotate(
      NeedsOfStaff,
      "settings",
    ),
    /** What came in and what was ordered in the last days, months or years. */
    HttpApiEndpoint.get("trend", "/trend", { query: { step: Step }, success: Trend, error }).annotate(
      NeedsOfStaff,
      "reports.income",
    ),
    /** How many customers were there in the last quarter of an hour, and the latest of them. */
    HttpApiEndpoint.get("onlineCustomers", "/online-customers", { success: OnlineCustomers, error }).annotate(
      NeedsOfStaff,
      "customers",
    ),
    /** The administrators who were there in the last quarter of an hour. */
    HttpApiEndpoint.get("onlineStaff", "/online-staff", { success: Schema.Array(Present), error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /**
     * What the one who asks is told, the latest first: where colleagues have named them with an `@` before their name,
     * what others did to the records that they watch, that a colleague who has lost the second step waits to be let in, how
     * the daily work went, and that a newer release of wsctl is out.
     * What they have not read yet is in it, and what is not older than two weeks. What they may not see any more is not.
     */
    HttpApiEndpoint.get("notices", "/notices", { success: Schema.Array(Notice), error }).annotate(NeedsOfStaff, "any"),
    /** Says up to where the one who asks has read what they are told. */
    HttpApiEndpoint.put("readNotices", "/notices/read", { payload: Reading, error }).annotate(NeedsOfStaff, "any"),
    /** The records that the one who asks watches. Tickets and projects say themselves who watches them. */
    HttpApiEndpoint.get("watched", "/watched", { success: Schema.Array(Watchable), error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** Says whether the one who asks is told of what others do to a record, and for a customer also to all that they have. */
    HttpApiEndpoint.put("watch", "/watched", {
      payload: Schema.Struct({ about: Watchable, watches: Schema.Boolean }),
      error,
    }).annotate(NeedsOfStaff, "any"),
    /**
     * What was paid today, in this month and in this year, less what was paid back, each with what it was at the same
     * time of the day, the month or the year before.
     */
    HttpApiEndpoint.get("income", "/income", { success: Income, error }).annotate(NeedsOfStaff, "reports.income"),
  )
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
