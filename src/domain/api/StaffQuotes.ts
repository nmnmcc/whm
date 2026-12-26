/** Quotes, for the staff who write them. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused, TooMany } from "../Errors.ts";
import { InvoiceId, QuoteFileId, QuoteId } from "../Ids.ts";
import { Page } from "../Page.ts";
import {
  QuoteAcceptance,
  QuotedChange,
  QuoteInput,
  QuoteMessageInput,
  QuoteSetback,
  StaffQuoteEntry,
  StaffQuoteFilter,
  StaffQuoteView,
} from "../Quotes.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { Download } from "./Files.ts";

const error = [Refused, NotFound];
const params = { id: QuoteId };

export class StaffQuotesApi extends HttpApiGroup.make("staffQuotes")
  .add(
    /** The quotes, the newest first. */
    HttpApiEndpoint.get("list", "/quotes", { query: StaffQuoteFilter, success: Page(StaffQuoteEntry), error }),
    /** Writes a quote. The customer sees it when it is sent. */
    HttpApiEndpoint.post("add", "/quotes", { payload: QuoteInput, success: QuoteId, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /**
     * Writes a quote for another plan, term or other options of a service, with what is to be paid for that today. It is a
     * draft, and valid no longer than the service is paid for. Once it is accepted and paid, the service is changed.
     */
    HttpApiEndpoint.post("offerChange", "/quotes/changes", { payload: QuotedChange, success: QuoteId, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** A quote, with what staff have written about it. */
    HttpApiEndpoint.get("get", "/quotes/:id", { params, success: StaffQuoteView, error }),
    /** Changes a quote. */
    HttpApiEndpoint.put("edit", "/quotes/:id", { params, payload: QuoteInput, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** Deletes a quote. */
    HttpApiEndpoint.delete("remove", "/quotes/:id", { params, error }).annotate(NeedsOfStaff, "billing.delete"),
    /** Writes another quote like this one, which is a draft. */
    HttpApiEndpoint.post("duplicate", "/quotes/:id/copies", { params, success: QuoteId, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** Sends a quote to the customer. */
    HttpApiEndpoint.post("send", "/quotes/:id/delivery", { params, error }).annotate(NeedsOfStaff, "billing.change"),
    /** Answers the invoice that is due now. */
    HttpApiEndpoint.post("accept", "/quotes/:id/acceptance", {
      params,
      payload: QuoteAcceptance,
      success: InvoiceId,
      error: [...error, TooMany],
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Answers the customer about a quote. What they have asked waits no longer then. */
    HttpApiEndpoint.post("answer", "/quotes/:id/messages", { params, payload: QuoteMessageInput, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** A file that came with a message about a quote. */
    HttpApiEndpoint.get("download", "/quotes/:id/files/:fileId", {
      params: { ...params, fileId: QuoteFileId },
      success: Download,
      error,
    }),
    /** The customer cannot accept it any more until it is sent again. */
    HttpApiEndpoint.put("setBack", "/quotes/:id/stage", { params, payload: QuoteSetback, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
  )
  .annotate(AreaOfStaff, "billing")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
