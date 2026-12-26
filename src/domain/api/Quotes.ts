/** The quotes that a customer has received. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused, TooMany } from "../Errors.ts";
import { InvoiceId, QuoteFileId, QuoteId } from "../Ids.ts";
import { OrderToQuote } from "../Orders.ts";
import { Page } from "../Page.ts";
import {
  OwnQuoteAcceptance,
  OwnQuoteEntry,
  OwnQuoteFilter,
  OwnQuoteSummary,
  QuoteChange,
  QuoteMessageInput,
  QuoteView,
} from "../Quotes.ts";
import { AreaOfCustomer, CustomerAccess, NeedsOfCustomer } from "./Access.ts";
import { Download, UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const params = { id: QuoteId };

export class QuotesApi extends HttpApiGroup.make("quotes")
  .add(
    /** The quotes for the account, the newest first. */
    HttpApiEndpoint.get("list", "/quotes", { query: OwnQuoteFilter, success: Page(OwnQuoteEntry), error }),
    /**
     * Makes a quote of what could be ordered, which holds its prices, and mails it to whoever decides. Whoever may not
     * order can send it to nobody but the owner of the account, who accepts it. Accepting it places the order. Nobody
     * makes one who gets to one website only.
     */
    HttpApiEndpoint.post("make", "/quotes", { payload: OrderToQuote, success: QuoteId, error: limited }).annotate(
      NeedsOfCustomer,
      "whole",
    ),
    /** By what that list can be narrowed down. */
    HttpApiEndpoint.get("summary", "/quotes/summary", { success: OwnQuoteSummary, error }),
    /** A quote, with what both sides have written about it. */
    HttpApiEndpoint.get("get", "/quotes/:id", { params, success: QuoteView, error }),
    /**
     * Accepts a quote as it was read, and answers the invoice that is due now. One that was made of a cart is an order,
     * which only somebody accepts who may order.
     */
    HttpApiEndpoint.post("accept", "/quotes/:id/acceptance", {
      params,
      payload: OwnQuoteAcceptance,
      success: InvoiceId,
      error: limited,
    }).annotate(NeedsOfCustomer, "quotes"),
    /** Declines a quote. */
    HttpApiEndpoint.post("decline", "/quotes/:id/refusal", { params, error }).annotate(NeedsOfCustomer, "quotes"),
    /** Writes to the operator about a quote. */
    HttpApiEndpoint.post("write", "/quotes/:id/messages", { params, payload: QuoteMessageInput, error }).annotate(
      NeedsOfCustomer,
      "quotes",
    ),
    /**
     * Asks for another quantity of a line, or for the work on a certain day. The quote stays as it is until the operator
     * changes it, and can be accepted meanwhile.
     */
    HttpApiEndpoint.post("askForChange", "/quotes/:id/changes", { params, payload: withFiles(QuoteChange), error })
      .middleware(UploadLimit)
      .annotate(NeedsOfCustomer, "quotes"),
    /** Asks for the same offer once more, after its last day or after it was declined. */
    HttpApiEndpoint.post("askAgain", "/quotes/:id/renewal", { params, error }).annotate(NeedsOfCustomer, "quotes"),
    /** A file that came with a message about a quote. */
    HttpApiEndpoint.get("download", "/quotes/:id/files/:fileId", {
      params: { ...params, fileId: QuoteFileId },
      success: Download,
      error,
    }),
  )
  .annotate(AreaOfCustomer, "quotes")
  .middleware(CustomerAccess) {}
