/** What waits for the staff, what happened, and what went wrong. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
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
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const failure = { id: FailureId };

export class LogsApi extends HttpApiGroup.make("logs")
  .add(
    HttpApiEndpoint.get("activities", "/activities", { query: ActivityFilter, success: Page(ActivityEntry), error }),
    HttpApiEndpoint.get("calls", "/module-calls", { query: ModuleLogFilter, success: Page(ModuleLogEntry), error }),
    HttpApiEndpoint.get("failures", "/failures", { query: FailureFilter, success: Page(FailureEntry), error }),
    HttpApiEndpoint.post("retry", "/failures/:id/retry", { params: failure, error }).annotate(NeedsOfStaff, "settings"),
    HttpApiEndpoint.post("retryAll", "/failures/retry", { error }).annotate(NeedsOfStaff, "settings"),
    HttpApiEndpoint.delete("dismiss", "/failures/:id", { params: failure, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Has the daily work done at once. */
    HttpApiEndpoint.post("orderDaily", "/daily-work", { error }).annotate(NeedsOfStaff, "settings"),
  )
  .annotate(NeedsOfStaff, "logs")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

/** The numbers on the first page of the staff. */
export class OverviewApi extends HttpApiGroup.make("overview")
  .add(
    HttpApiEndpoint.get("counts", "/overview", { success: Overview, error }).annotate(NeedsOfStaff, "any"),
    HttpApiEndpoint.get("income", "/income", { success: Income, error }).annotate(NeedsOfStaff, "reports.income"),
  )
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
