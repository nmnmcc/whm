/** Invoices, what corrects them, and quotes as files to keep or to print. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { InvoicesInFile, OwnInvoicesInFile } from "../Documents.ts";
import { Syntax } from "../Electronic.ts";
import { NotFound, Refused } from "../Errors.ts";
import { CorrectionId, InvoiceId, QuoteId, TransactionId } from "../Ids.ts";
import { Language } from "../Language.ts";
import { AreaOfStaff, CustomerAccess, NeedsOfCustomer, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const success = HttpApiSchema.StreamUint8Array({ contentType: "application/pdf" });

/** The invoice as PDF. */
const ofInvoice = HttpApiEndpoint.get("invoice", "/invoices/:id/document", {
  params: { id: InvoiceId },
  success,
  error,
});
/** The credit note or debit note as PDF. */
const ofCorrection = HttpApiEndpoint.get("correction", "/corrections/:id/document", {
  params: { id: CorrectionId },
  success,
  error,
});
/** The quote as PDF. */
const ofQuote = HttpApiEndpoint.get("quote", "/quotes/:id/document", { params: { id: QuoteId }, success, error });

/** The e-invoice of an invoice or of what corrects it, which those of accounts that receive e-invoices have. */
const xml = HttpApiSchema.StreamUint8Array({ contentType: "application/xml" });
/** The invoice as XML that accounting programs read, in the syntax that is asked for. */
const electronicOfInvoice = HttpApiEndpoint.get("invoiceXml", "/invoices/:id/einvoice/:syntax", {
  params: { id: InvoiceId, syntax: Syntax },
  success: xml,
  error,
});
/** The credit note or debit note as XML that accounting programs read, in the syntax that is asked for. */
const electronicOfCorrection = HttpApiEndpoint.get("correctionXml", "/corrections/:id/einvoice/:syntax", {
  params: { id: CorrectionId, syntax: Syntax },
  success: xml,
  error,
});

/** Invoices, what corrects them, and quotes of the account as files to keep or to print. */
export class DocumentsApi extends HttpApiGroup.make("documents")
  .add(
    ofInvoice.annotate(NeedsOfCustomer, "billing"),
    /** Several invoices in one PDF. */
    HttpApiEndpoint.get("invoices", "/documents/invoices", { query: OwnInvoicesInFile, success, error }).annotate(
      NeedsOfCustomer,
      "billing",
    ),
    ofCorrection.annotate(NeedsOfCustomer, "billing"),
    electronicOfInvoice.annotate(NeedsOfCustomer, "billing"),
    electronicOfCorrection.annotate(NeedsOfCustomer, "billing"),
    ofQuote.annotate(NeedsOfCustomer, "quotes"),
  )
  .middleware(CustomerAccess) {}

/** Invoices, what corrects them, quotes and receipts of all customers as files to keep or to print. */
export class StaffDocumentsApi extends HttpApiGroup.make("staffDocuments")
  .add(
    ofInvoice,
    ofCorrection,
    electronicOfInvoice,
    electronicOfCorrection,
    ofQuote,
    /** The receipt for a payment that has arrived, as PDF. What was paid to the customer, or taken out of the books, has none. */
    HttpApiEndpoint.get("receipt", "/transactions/:id/receipt", { params: { id: TransactionId }, success, error }),
    /** Many invoices in one file. */
    HttpApiEndpoint.get("invoices", "/documents/invoices", { query: InvoicesInFile, success, error }),
    /** How many that would be. One more than a file can have if there are too many. */
    HttpApiEndpoint.get("invoicesInFile", "/documents/invoices/count", {
      query: InvoicesInFile,
      success: Schema.Int,
      error,
    }),
    /** A made-up invoice, which shows how documents look. */
    HttpApiEndpoint.get("sample", "/documents/sample", { query: { language: Language }, success, error }),
  )
  .annotate(AreaOfStaff, "billing")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
