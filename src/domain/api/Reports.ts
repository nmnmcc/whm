/** Reports about the business, to look at and as files, and the exports that staff put together. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { BooksView } from "../Books.ts";
import { Forbidden, NotFound, Refused } from "../Errors.ts";
import { ExportInput, ExportView } from "../Exports.ts";
import { ExportId } from "../Ids.ts";
import { ReportFigure, ReportName, ReportView } from "../Reports.ts";
import { SpanFilter } from "../Spans.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

/** Each report has a permission of its own. Without it the answer is `Forbidden`. */
const error = [Refused, NotFound, Forbidden];
const params = { name: ReportName };
const anExport = { id: ExportId };
const csv = HttpApiSchema.StreamUint8Array({ contentType: "text/csv" });

export class ReportsApi extends HttpApiGroup.make("reports")
  .add(
    /**
     * What each report comes to that the administrator may see: one number for all of its rows, for the time that the
     * report is about unless somebody asks for another.
     */
    HttpApiEndpoint.get("figures", "/report-figures", { success: Schema.Array(ReportFigure), error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /**
     * A report for the days that are asked for. Without them it is about this month, or about this quarter if it is
     * about taxes or tickets, and about this year if it compares months.
     */
    HttpApiEndpoint.get("get", "/reports/:name", { params, query: SpanFilter, success: ReportView, error }),
    /** The whole report for a spreadsheet, for the same days, in the language of whoever asks. */
    HttpApiEndpoint.get("file", "/reports/:name/file", {
      params,
      query: SpanFilter,
      success: csv,
      error,
    }),
    /** The exports that the administrator may see. */
    HttpApiEndpoint.get("exports", "/exports", { success: Schema.Array(ExportView), error }),
    /** An export: which records it is about, its columns, and its filters. */
    HttpApiEndpoint.get("export", "/exports/:id", { params: anExport, success: ExportView, error }),
    /** Adds an export. It has what is there when somebody downloads it. */
    HttpApiEndpoint.post("addExport", "/exports", { payload: ExportInput, success: ExportId, error }).annotate(
      NeedsOfStaff,
      "reports",
    ),
    /** Changes an export. */
    HttpApiEndpoint.put("editExport", "/exports/:id", { params: anExport, payload: ExportInput, error }).annotate(
      NeedsOfStaff,
      "reports",
    ),
    /** Deletes an export. */
    HttpApiEndpoint.delete("removeExport", "/exports/:id", { params: anExport, error }).annotate(
      NeedsOfStaff,
      "reports",
    ),
    /** All rows of an export, in the language of whoever asks. */
    HttpApiEndpoint.get("exportFile", "/exports/:id/file", { params: anExport, success: csv, error }),
    /** The books are what billing has posted, and belong to it. */
    HttpApiEndpoint.get("books", "/books", { query: SpanFilter, success: BooksView, error }).annotate(
      NeedsOfStaff,
      "billing",
    ),
    /** The postings of some days, in the language of whoever asks. */
    HttpApiEndpoint.get("journal", "/books/journal", { query: SpanFilter, success: csv, error }).annotate(
      NeedsOfStaff,
      "billing",
    ),
    /** The postings of some days as a batch for DATEV, in German. */
    HttpApiEndpoint.get("datev", "/books/datev", { query: SpanFilter, success: csv, error }).annotate(
      NeedsOfStaff,
      "billing",
    ),
  )
  .annotate(AreaOfStaff, "reports")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
