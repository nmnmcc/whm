/** The quotes that a customer has received. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { InvoiceId, QuoteId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { QuoteEntry, QuoteFilter, QuoteRead, QuoteView } from "../Quotes.ts";
import { AreaOfCustomer, CustomerAccess, NeedsOfCustomer } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: QuoteId };

export class QuotesApi extends HttpApiGroup.make("quotes")
  .add(
    /** The quotes for the account, the newest first. */
    HttpApiEndpoint.get("list", "/quotes", { query: QuoteFilter, success: Page(QuoteEntry), error }),
    /** A quote. */
    HttpApiEndpoint.get("get", "/quotes/:id", { params, success: QuoteView, error }),
    /** Accepts a quote as it was read, and answers the invoice that is due now. */
    HttpApiEndpoint.post("accept", "/quotes/:id/acceptance", {
      params,
      payload: QuoteRead,
      success: InvoiceId,
      error,
    }).annotate(NeedsOfCustomer, "quotes"),
    /** Declines a quote. */
    HttpApiEndpoint.post("decline", "/quotes/:id/refusal", { params, error }).annotate(NeedsOfCustomer, "quotes"),
  )
  .annotate(AreaOfCustomer, "quotes")
  .middleware(CustomerAccess) {}
