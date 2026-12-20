/** Invoices, what corrects them, and quotes as files to keep or to print. */
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import { CorrectionId, InvoiceId, QuoteId } from "../Ids.ts";
import { CustomerAccess, NeedsOfCustomer, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const success = HttpApiSchema.StreamUint8Array({ contentType: "application/pdf" });

const ofInvoice = HttpApiEndpoint.get("invoice", "/invoices/:id/document", {
  params: { id: InvoiceId },
  success,
  error,
});
const ofCorrection = HttpApiEndpoint.get("correction", "/corrections/:id/document", {
  params: { id: CorrectionId },
  success,
  error,
});
const ofQuote = HttpApiEndpoint.get("quote", "/quotes/:id/document", { params: { id: QuoteId }, success, error });

export class DocumentsApi extends HttpApiGroup.make("documents")
  .add(ofInvoice, ofCorrection, ofQuote)
  .annotate(NeedsOfCustomer, "billing")
  .middleware(CustomerAccess) {}

export class StaffDocumentsApi extends HttpApiGroup.make("staffDocuments")
  .add(ofInvoice, ofCorrection, ofQuote)
  .annotate(NeedsOfStaff, "billing")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
