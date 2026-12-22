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
  ModuleLogEntry,
  ModuleLogFilter,
} from "../Logs.ts";
import { Page } from "../Page.ts";
import { Income, Overview } from "../Reports.ts";
import { Found, Search } from "../Search.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const failure = { id: FailureId };

export class LogsApi extends HttpApiGroup.make("logs")
  .add(
    HttpApiEndpoint.get("activities", "/activities", { query: ActivityFilter, success: Page(ActivityEntry), error }),
    HttpApiEndpoint.get("calls", "/module-calls", { query: ModuleLogFilter, success: Page(ModuleLogEntry), error }),
    HttpApiEndpoint.get("failures", "/failures", { query: FailureFilter, success: Page(FailureEntry), error }),
    HttpApiEndpoint.post("retry", "/failures/:id/retry", { params: failure, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    HttpApiEndpoint.post("retryAll", "/failures/retry", { error }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.delete("dismiss", "/failures/:id", { params: failure, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** The days on which the daily work was done, the latest first. */
    HttpApiEndpoint.get("dailyDays", "/daily-work", { query: DailyFilter, success: Page(DailySummary), error }),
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

/** The numbers on the first page of the staff. */
export class OverviewApi extends HttpApiGroup.make("overview")
  .add(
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
    HttpApiEndpoint.put("arrange", "/arrangement", { payload: Arranged, error }).annotate(NeedsOfStaff, "any"),
    /** What came in and what was ordered in the last days, months or years. */
    HttpApiEndpoint.get("trend", "/trend", { query: { step: Step }, success: Trend, error }).annotate(
      NeedsOfStaff,
      "reports.income",
    ),
    HttpApiEndpoint.get("onlineCustomers", "/online-customers", { success: OnlineCustomers, error }).annotate(
      NeedsOfStaff,
      "customers",
    ),
    HttpApiEndpoint.get("onlineStaff", "/online-staff", { success: Schema.Array(OnlineColleague), error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    HttpApiEndpoint.get("income", "/income", { success: Income, error }).annotate(NeedsOfStaff, "reports.income"),
  )
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
