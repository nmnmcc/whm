/** Invoices and quotes as files to keep or to print. */
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { InvoiceId, QuoteId } from "../Ids.ts";
import { CustomerAccess, NeedsOfCustomer, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const success = HttpApiSchema.StreamUint8Array({ contentType: "application/pdf" });

const ofInvoice = HttpApiEndpoint.get("invoice", "/invoices/:id/document", {
  params: { id: InvoiceId },
  success,
  error,
});
const ofQuote = HttpApiEndpoint.get("quote", "/quotes/:id/document", { params: { id: QuoteId }, success, error });

export class DocumentsApi extends HttpApiGroup.make("documents")
  .add(ofInvoice.annotate(NeedsOfCustomer, "billing"), ofQuote.annotate(NeedsOfCustomer, "quotes"))
  .middleware(CustomerAccess) {}

export class StaffDocumentsApi extends HttpApiGroup.make("staffDocuments")
  .add(ofInvoice, ofQuote)
  .annotate(NeedsOfStaff, "billing")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
