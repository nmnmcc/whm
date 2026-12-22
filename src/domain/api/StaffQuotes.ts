/** Quotes, for the staff who write them. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { InvoiceId, QuoteId } from "../Ids.ts";
import { Page } from "../Page.ts";
import {
  QuoteAcceptance,
  QuoteInput,
  QuoteSetback,
  StaffQuoteEntry,
  StaffQuoteFilter,
  StaffQuoteView,
} from "../Quotes.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: QuoteId };

export class StaffQuotesApi extends HttpApiGroup.make("staffQuotes")
  .add(
    HttpApiEndpoint.get("list", "/quotes", { query: StaffQuoteFilter, success: Page(StaffQuoteEntry), error }),
    HttpApiEndpoint.post("add", "/quotes", { payload: QuoteInput, success: QuoteId, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    HttpApiEndpoint.get("get", "/quotes/:id", { params, success: StaffQuoteView, error }),
    HttpApiEndpoint.put("edit", "/quotes/:id", { params, payload: QuoteInput, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    HttpApiEndpoint.delete("remove", "/quotes/:id", { params, error }).annotate(NeedsOfStaff, "billing.delete"),
    HttpApiEndpoint.post("duplicate", "/quotes/:id/copies", { params, success: QuoteId, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    HttpApiEndpoint.post("send", "/quotes/:id/delivery", { params, error }).annotate(NeedsOfStaff, "billing.change"),
    /** Answers the invoice that is due now. */
    HttpApiEndpoint.post("accept", "/quotes/:id/acceptance", {
      params,
      payload: QuoteAcceptance,
      success: InvoiceId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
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
