/** Invoices, payments and credit, for staff. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { CreditNoteInput, DebitNoteInput, StaffCorrectionEntry, StaffCorrectionFilter } from "../Corrections.ts";
import { CreditChange, CreditFilter, StaffCreditEntryView } from "../Credit.ts";
import { NotFound, Refused } from "../Errors.ts";
import { HoldInput } from "../Hold.ts";
import { CorrectionId, CustomerId, InvoiceId, PayMethodId, TransactionId } from "../Ids.ts";
import {
  Deferral,
  InvoiceEdit,
  InvoiceInput,
  InvoiceMerger,
  InvoiceReplacement,
  InvoiceSplit,
  StaffInvoiceEntry,
  StaffInvoiceFilter,
  StaffInvoiceView,
  Withdrawal,
} from "../Invoices.ts";
import { Page } from "../Page.ts";
import { Outcome, PayMethodView, ReceivedPayment, Refund, TransactionEntry, TransactionFilter } from "../Payments.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const invoice = { id: InvoiceId };
const customer = { id: CustomerId };

export class StaffBillingApi extends HttpApiGroup.make("staffBilling")
  .add(
    HttpApiEndpoint.get("invoices", "/invoices", {
      query: StaffInvoiceFilter,
      success: Page(StaffInvoiceEntry),
      error,
    }),
    /** Writes a draft. */
    HttpApiEndpoint.post("addInvoice", "/customers/:id/invoices", {
      params: customer,
      payload: InvoiceInput,
      success: InvoiceId,
      error,
    }),
    HttpApiEndpoint.get("invoice", "/invoices/:id", { params: invoice, success: StaffInvoiceView, error }),
    HttpApiEndpoint.put("editInvoice", "/invoices/:id", { params: invoice, payload: InvoiceEdit, error }),
    HttpApiEndpoint.post("issueInvoice", "/invoices/:id/issue", {
      params: invoice,
      /** Whether the customer gets it by mail. */
      payload: Schema.Struct({ announce: Schema.Boolean }),
      error,
    }),
    /** Writes a draft with the same lines. */
    HttpApiEndpoint.post("copyInvoice", "/invoices/:id/copies", { params: invoice, success: InvoiceId, error }),
    /** Issues an invoice as it should have been, and takes the old one back with a credit note. */
    HttpApiEndpoint.post("replaceInvoice", "/invoices/:id/replacements", {
      params: invoice,
      payload: InvoiceReplacement,
      success: InvoiceId,
      error,
    }),
    /** Moves lines of a draft to a draft of their own. */
    HttpApiEndpoint.post("splitInvoice", "/invoices/:id/parts", {
      params: invoice,
      payload: InvoiceSplit,
      success: InvoiceId,
      error,
    }),
    /** Issues one invoice in place of several that are unpaid. */
    HttpApiEndpoint.post("mergeInvoices", "/customers/:id/merged-invoices", {
      params: customer,
      payload: InvoiceMerger,
      success: InvoiceId,
      error,
    }),
    HttpApiEndpoint.post("cancelInvoice", "/invoices/:id/cancellation", {
      params: invoice,
      payload: Withdrawal,
      error,
    }),
    /** Takes back chosen lines of an invoice that was issued, or parts of them. */
    HttpApiEndpoint.post("addCreditNote", "/invoices/:id/credit-notes", {
      params: invoice,
      payload: CreditNoteInput,
      success: CorrectionId,
      error,
    }),
    /** Adds something to an invoice that was issued. */
    HttpApiEndpoint.post("addDebitNote", "/invoices/:id/debit-notes", {
      params: invoice,
      payload: DebitNoteInput,
      success: CorrectionId,
      error,
    }),
    HttpApiEndpoint.get("corrections", "/corrections", {
      query: StaffCorrectionFilter,
      success: Page(StaffCorrectionEntry),
      error,
    }),
    /** Gives the customer more time to pay. */
    HttpApiEndpoint.put("deferInvoice", "/invoices/:id/due-day", { params: invoice, payload: Deferral, error }),
    /** Leaves an unpaid invoice alone: it is not reminded of, charged or fined. */
    HttpApiEndpoint.put("holdInvoice", "/invoices/:id/hold", { params: invoice, payload: HoldInput, error }),
    HttpApiEndpoint.delete("releaseInvoice", "/invoices/:id/hold", { params: invoice, error }),
    HttpApiEndpoint.post("resendInvoice", "/invoices/:id/mails", { params: invoice, error }),
    HttpApiEndpoint.post("addPayment", "/invoices/:id/payments", {
      params: invoice,
      payload: ReceivedPayment,
      error,
    }),
    HttpApiEndpoint.post("charge", "/invoices/:id/charges", {
      params: invoice,
      payload: Schema.Struct({ payMethodId: PayMethodId }),
      success: Outcome,
      error,
    }),
    HttpApiEndpoint.post("payFromCredit", "/invoices/:id/credit", { params: invoice, error }),
    HttpApiEndpoint.get("transactions", "/transactions", {
      query: TransactionFilter,
      success: Page(TransactionEntry),
      error,
    }),
    HttpApiEndpoint.post("refund", "/transactions/:id/refunds", {
      params: { id: TransactionId },
      payload: Refund,
      success: Outcome,
      error,
    }).annotate(NeedsOfStaff, "billing.refunds"),
    /** Takes a payment out of the books that never was one. The invoice is owed again. */
    HttpApiEndpoint.post("strikePayment", "/transactions/:id/strikes", {
      params: { id: TransactionId },
      error,
    }).annotate(NeedsOfStaff, "billing.refunds"),
    HttpApiEndpoint.get("credit", "/customers/:id/credit", {
      params: customer,
      query: CreditFilter,
      success: Page(StaffCreditEntryView),
      error,
    }),
    HttpApiEndpoint.post("adjustCredit", "/customers/:id/credit", { params: customer, payload: CreditChange, error }),
    HttpApiEndpoint.get("payMethods", "/customers/:id/payment-methods", {
      params: customer,
      success: Schema.Array(PayMethodView),
      error,
    }),
  )
  .annotate(NeedsOfStaff, "billing")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
