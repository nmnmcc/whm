/** What waits for the staff, what happened, and what went wrong. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Arranged, OnlineColleague, OnlineCustomers, Step, Trend } from "../Arrangement.ts";
import { CalendarDate } from "../CalendarDate.ts";
import { DailyEntry, DailyEntryFilter, DailyFilter, DailySummary } from "../DailyWork.ts";
import { NotFound, Refused } from "../Errors.ts";
import { Health, StepState } from "../Health.ts";
import { FailureId } from "../Ids.ts";
import {
  ActivityEntry,
  ActivityFilter,
  FailureEntry,
  FailureFilter,
  MistakeEntry,
  MistakeFilter,
  ModuleLogEntry,
  ModuleLogFilter,
} from "../Logs.ts";
import { Page } from "../Page.ts";
import { Income, Overview } from "../Reports.ts";
import { Found, Search } from "../Search.ts";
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
    /** The jobs that wsctl has given up, the newest first. */
    HttpApiEndpoint.get("failures", "/failures", { query: FailureFilter, success: Page(FailureEntry), error }),
    /** Does a job again that was given up. */
    HttpApiEndpoint.post("retry", "/failures/:id/retry", { params: failure, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Does all jobs again that were given up. */
    HttpApiEndpoint.post("retryAll", "/failures/retry", { error }).annotate(NeedsOfStaff, "settings.change"),
    /** Forgets a job that was given up, as it is not needed any more. */
    HttpApiEndpoint.delete("dismiss", "/failures/:id", { params: failure, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** The days on which the daily work was done, the latest first. */
    HttpApiEndpoint.get("dailyDays", "/daily-work", { query: DailyFilter, success: Page(DailySummary), error }),
    /** What the daily work of a day has done. */
    HttpApiEndpoint.get("dailyDay", "/daily-work/:day", {
      params: { day: CalendarDate },
      query: DailyEntryFilter,
      success: Schema.Struct({ summary: DailySummary, entries: Page(DailyEntry) }),
      error,
    }),
    /** Has the daily work done at once. */
    HttpApiEndpoint.post("orderDaily", "/daily-work", { error }).annotate(NeedsOfStaff, "settings.change"),
  )
  .annotate(AreaOfStaff, "logs")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

/** What the first page of the staff shows. */
export class OverviewApi extends HttpApiGroup.make("overview")
  .add(
    /** What waits for somebody, as the first page of the staff shows it. */
    HttpApiEndpoint.get("counts", "/overview", { success: Overview, error }).annotate(NeedsOfStaff, "any"),
    /** Records of any kind that have each word of what is looked for, as far as the one who asks may see them. */
    HttpApiEndpoint.get("search", "/search", { query: Search, success: Found, error }).annotate(NeedsOfStaff, "any"),
    /** What the staff should look at, and what wsctl runs on. */
    HttpApiEndpoint.get("health", "/health", { success: Health, error }).annotate(NeedsOfStaff, "logs"),
    /** What is done, and what is still to be done, until customers can come. */
    HttpApiEndpoint.get("firstSteps", "/first-steps", { success: Schema.Array(StepState), error }).annotate(
      NeedsOfStaff,
      "settings",
    ),
    /** How the one who asks has arranged their first page, with the parts that they may see. */
    HttpApiEndpoint.get("arrangement", "/arrangement", { success: Arranged, error }).annotate(NeedsOfStaff, "any"),
    /** Puts the parts of the first page in another order, for the administrator who asks. */
    HttpApiEndpoint.put("arrange", "/arrangement", { payload: Arranged, error }).annotate(NeedsOfStaff, "any"),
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
    /** The administrators who were there a moment ago. */
    HttpApiEndpoint.get("onlineStaff", "/online-staff", { success: Schema.Array(OnlineColleague), error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** What was paid today and in this month, less what was paid back. */
    HttpApiEndpoint.get("income", "/income", { success: Income, error }).annotate(NeedsOfStaff, "reports.income"),
  )
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
