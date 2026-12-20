/** Reports about the business, to look at and as files. */
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { ReportName, ReportView } from "../Reports.ts";
import { SpanFilter } from "../Spans.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { name: ReportName };

export class ReportsApi extends HttpApiGroup.make("reports")
  .add(
    HttpApiEndpoint.get("get", "/reports/:name", { params, query: SpanFilter, success: ReportView, error }),
    /** The whole report for a spreadsheet, in the language of whoever asks. */
    HttpApiEndpoint.get("file", "/reports/:name/file", {
      params,
      query: SpanFilter,
      success: HttpApiSchema.StreamUint8Array({ contentType: "text/csv" }),
      error,
    }),
  )
  .annotate(NeedsOfStaff, "reports")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
