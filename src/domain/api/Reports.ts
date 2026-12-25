/** Reports about the business, to look at and as files, and the exports that staff put together. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import {
  BooksEntry,
  BooksEntryFilter,
  BooksFilter,
  BooksMonthView,
  BooksView,
  BooksYear,
  BooksYearFilter,
} from "../Books.ts";
import { Month } from "../CalendarDate.ts";
import { DispatchInput, DispatchRecipient, DispatchView } from "../Dispatches.ts";
import { Forbidden, NotFound, Refused } from "../Errors.ts";
import { ExportContents, ExportFigure, ExportInput, ExportPreview, ExportView } from "../Exports.ts";
import { BooksHandoverId, DispatchId, ExportId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { ReportFigure, ReportName, ReportView } from "../Reports.ts";
import { SpanFilter } from "../Spans.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

/** Each report has a permission of its own. Without it the answer is `Forbidden`. */
const error = [Refused, NotFound, Forbidden];
const params = { name: ReportName };
const anExport = { id: ExportId };
const dispatch = { id: DispatchId };
const month = { month: Month };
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
    /** How many rows the file of each of these exports has now. */
    HttpApiEndpoint.get("exportFigures", "/export-figures", { success: Schema.Array(ExportFigure), error }),
    /** The first rows that an export would have, and how many there are. Nothing is saved. */
    HttpApiEndpoint.post("previewExport", "/exports/preview", {
      payload: ExportContents,
      success: ExportPreview,
      error,
    }).annotate(NeedsOfStaff, "reports"),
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
    /**
     * What goes out by itself: reports and exports as a mail, how often and to whom. Only those are in it of which the
     * administrator may see all that goes out.
     */
    HttpApiEndpoint.get("dispatches", "/dispatches", { success: Schema.Array(DispatchView), error }),
    /** The administrators who can get reports, as they may see any. */
    HttpApiEndpoint.get("dispatchRecipients", "/dispatch-recipients", {
      success: Schema.Array(DispatchRecipient),
      error,
    }),
    /**
     * Has reports and exports go out again and again. Whoever adds it, and each administrator who gets it, must be allowed
     * to see all of it. An address of an administrator stands for them.
     */
    HttpApiEndpoint.post("addDispatch", "/dispatches", { payload: DispatchInput, success: DispatchId, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Changes what goes out, when and to whom. What was due until then does not go out any more. */
    HttpApiEndpoint.put("editDispatch", "/dispatches/:id", { params: dispatch, payload: DispatchInput, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Pauses it, or has it go on. What would have gone out in a pause does not. */
    HttpApiEndpoint.put("switchDispatch", "/dispatches/:id/enabled", {
      params: dispatch,
      payload: Schema.Struct({ enabled: Schema.Boolean }),
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Sends it at once to all who get it. The next time stays as it is. */
    HttpApiEndpoint.post("sendDispatch", "/dispatches/:id/send", { params: dispatch, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Ends it. */
    HttpApiEndpoint.delete("removeDispatch", "/dispatches/:id", { params: dispatch, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    /** The books are what billing has posted, and belong to it. */
    HttpApiEndpoint.get("books", "/books", { query: BooksFilter, success: BooksView, error }).annotate(
      NeedsOfStaff,
      "billing",
    ),
    /** The months of a year with what was booked in them, and how much of it your accountant does not have yet. */
    HttpApiEndpoint.get("booksYear", "/books/months", { query: BooksYearFilter, success: BooksYear, error }).annotate(
      NeedsOfStaff,
      "billing",
    ),
    /** A month: what came in and went out, and what was handed over of it. */
    HttpApiEndpoint.get("booksMonth", "/books/months/:month", {
      params: month,
      success: BooksMonthView,
      error,
    }).annotate(NeedsOfStaff, "billing"),
    /** What was booked in a month with its postings, the newest first, in the language of whoever asks. */
    HttpApiEndpoint.get("booksEntries", "/books/months/:month/entries", {
      params: month,
      query: BooksEntryFilter,
      success: Page(BooksEntry),
      error,
    }).annotate(NeedsOfStaff, "billing"),
    /**
     * Notes that your accountant has everything of a month now. What is booked for these days later is then apart from
     * it, with a file of its own, so that nothing is imported twice. The month has to be over.
     */
    HttpApiEndpoint.post("handOverBooks", "/books/months/:month/handovers", {
      params: month,
      success: BooksHandoverId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Takes such a note back. What it was about counts as not handed over again. */
    HttpApiEndpoint.delete("takeBooksBack", "/books/handovers/:id", {
      params: { id: BooksHandoverId },
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** The postings of some days, in the language of whoever asks. */
    HttpApiEndpoint.get("journal", "/books/journal", { query: BooksFilter, success: csv, error }).annotate(
      NeedsOfStaff,
      "billing",
    ),
    /** The postings of some days as a batch for DATEV, in German. */
    HttpApiEndpoint.get("datev", "/books/datev", { query: BooksFilter, success: csv, error }).annotate(
      NeedsOfStaff,
      "billing",
    ),
  )
  .annotate(AreaOfStaff, "reports")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
