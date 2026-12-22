/** Invoices, payments and credit, for staff. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { ProviderBalances } from "../Balances.ts";
import {
  BillableEdit,
  BillableEntry,
  BillableFilter,
  BillableInput,
  BillableView,
  ProductOffer,
  ProductOfferFilter,
} from "../Billables.ts";
import { CreditNoteInput, DebitNoteInput, StaffCorrectionEntry, StaffCorrectionFilter } from "../Corrections.ts";
import { CreditChange, CreditFilter, CreditPurchase, StaffCreditEntryView } from "../Credit.ts";
import { Answer, DisputeEntry, DisputeFilter, DisputeView } from "../Disputes.ts";
import { NotFound, Refused } from "../Errors.ts";
import { HoldInput } from "../Hold.ts";
import { BillableId, CorrectionId, CustomerId, DisputeId, InvoiceId, PayMethodId, TransactionId } from "../Ids.ts";
import {
  Deferral,
  DueInvoicing,
  InvoiceEdit,
  InvoiceInput,
  InvoiceMerger,
  InvoiceReplacement,
  InvoiceSplit,
  StaffInvoiceEntry,
  StaffInvoiceFilter,
  StaffInvoiceView,
  WayChoice,
  Withdrawal,
} from "../Invoices.ts";
import { GatewayName } from "../Modules.ts";
import { Page } from "../Page.ts";
import {
  MoneyIn,
  MoneyOut,
  Outcome,
  Keepers,
  Keeping,
  PaymentLink,
  PayMethodEdit,
  PayMethodView,
  ReceivedPayment,
  Refund,
  StaffInvoiceGathering,
  TransactionEdit,
  TransactionEntry,
  TransactionFilter,
  TransactionView,
} from "../Payments.ts";
import { DeliveryView } from "../Peppol.ts";
import { RenewalChoice, UpcomingRenewals } from "../Renewals.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const invoice = { id: InvoiceId };
const customer = { id: CustomerId };
const billable = { id: BillableId };
const payMethod = { id: CustomerId, method: PayMethodId };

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
    /** How the invoice and its credit and debit notes went through Peppol. */
    HttpApiEndpoint.get("deliveries", "/invoices/:id/deliveries", {
      params: invoice,
      success: Schema.Array(DeliveryView),
      error,
    }),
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
    /** Asks for one payment of several invoices, which all stay. */
    HttpApiEndpoint.post("gatherInvoices", "/customers/:id/joint-payments", {
      params: customer,
      payload: StaffInvoiceGathering,
      success: PaymentLink,
      error,
    }),
    HttpApiEndpoint.get("billables", "/billables", { query: BillableFilter, success: Page(BillableEntry), error }),
    HttpApiEndpoint.post("addBillable", "/customers/:id/billables", {
      params: customer,
      payload: BillableInput,
      success: BillableId,
      error,
    }),
    HttpApiEndpoint.get("billable", "/billables/:id", { params: billable, success: BillableView, error }),
    HttpApiEndpoint.put("editBillable", "/billables/:id", { params: billable, payload: BillableEdit, error }),
    HttpApiEndpoint.delete("removeBillable", "/billables/:id", { params: billable, error }),
    /** What each product costs, to write it on an invoice or a quote by hand. */
    HttpApiEndpoint.get("productOffers", "/product-offers", {
      query: ProductOfferFilter,
      success: Schema.Array(ProductOffer),
      error,
    }),
    /** What the customer keeps, and what will be invoiced for it next. */
    HttpApiEndpoint.get("renewals", "/customers/:id/renewals", { params: customer, success: UpcomingRenewals, error }),
    /** Invoices the next period of what is chosen before its time, and other things once. */
    HttpApiEndpoint.post("invoiceAhead", "/customers/:id/renewals", {
      params: customer,
      payload: RenewalChoice,
      error,
    }),
    /** Invoices at once what the daily work would invoice today. */
    HttpApiEndpoint.post("invoiceDue", "/customers/:id/due-invoices", {
      params: customer,
      payload: DueInvoicing,
      error,
    }),
    /** Deletes a draft as if it had never been written. An invoice that was issued stays. */
    HttpApiEndpoint.delete("removeDraft", "/invoices/:id", { params: invoice, error }),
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
    /** Chooses the payment provider through which the invoice is paid and charged. */
    HttpApiEndpoint.put("chooseWay", "/invoices/:id/way", { params: invoice, payload: WayChoice, error }),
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
    HttpApiEndpoint.get("transaction", "/transactions/:id", {
      params: { id: TransactionId },
      success: TransactionView,
      error,
    }),
    HttpApiEndpoint.put("editTransaction", "/transactions/:id", {
      params: { id: TransactionId },
      payload: TransactionEdit,
      error,
    }),
    /** Notes money that has arrived, for several invoices or for none. */
    HttpApiEndpoint.post("receiveMoney", "/customers/:id/payments", {
      params: customer,
      payload: MoneyIn,
      success: TransactionId,
      error,
    }),
    /** Notes money that was paid to the customer for no invoice. */
    HttpApiEndpoint.post("payMoneyOut", "/customers/:id/payouts", {
      params: customer,
      payload: MoneyOut,
      success: TransactionId,
      error,
    }).annotate(NeedsOfStaff, "billing.refunds"),
    HttpApiEndpoint.post("refund", "/transactions/:id/refunds", {
      params: { id: TransactionId },
      payload: Refund,
      success: Outcome,
      error,
    }).annotate(NeedsOfStaff, "billing.refunds"),
    /** Takes money out of the books that never moved. The invoices that it paid are owed again. */
    HttpApiEndpoint.post("strikePayment", "/transactions/:id/strikes", {
      params: { id: TransactionId },
      error,
    }).annotate(NeedsOfStaff, "billing.refunds"),
    HttpApiEndpoint.get("disputes", "/disputes", {
      query: DisputeFilter,
      success: Page(DisputeEntry),
      error,
    }).annotate(NeedsOfStaff, "billing.disputes"),
    /** A dispute, with a first draft of its evidence until staff write their own. */
    HttpApiEndpoint.get("dispute", "/disputes/:id", {
      params: { id: DisputeId },
      success: DisputeView,
      error,
    }).annotate(NeedsOfStaff, "billing.disputes"),
    /** Gives the payment provider evidence for the bank. Submitted, it can change no more. */
    HttpApiEndpoint.put("answerDispute", "/disputes/:id/evidence", {
      params: { id: DisputeId },
      payload: Answer,
      error,
    }).annotate(NeedsOfStaff, "billing.disputes.answer"),
    /** Gives a dispute up: the payer keeps the money, and the payment leaves the books. */
    HttpApiEndpoint.post("acceptDispute", "/disputes/:id/acceptance", {
      params: { id: DisputeId },
      error,
    }).annotate(NeedsOfStaff, "billing.disputes.close"),
    /** What the payment providers hold, as they told it within the last quarter of an hour. */
    HttpApiEndpoint.get("balances", "/balances", { success: Schema.Array(ProviderBalances), error }).annotate(
      NeedsOfStaff,
      "billing.balances",
    ),
    /** Has the payment providers asked again for their balances. */
    HttpApiEndpoint.post("refreshBalances", "/balances/refresh", { error }).annotate(NeedsOfStaff, "billing.balances"),
    HttpApiEndpoint.get("credit", "/customers/:id/credit", {
      params: customer,
      query: CreditFilter,
      success: Page(StaffCreditEntryView),
      error,
    }),
    HttpApiEndpoint.post("adjustCredit", "/customers/:id/credit", { params: customer, payload: CreditChange, error }),
    /** An invoice that becomes credit when it is paid. The limits of what customers buy themselves are not for staff. */
    HttpApiEndpoint.post("invoiceCredit", "/customers/:id/credit/invoices", {
      params: customer,
      payload: CreditPurchase,
      success: InvoiceId,
      error,
    }),
    HttpApiEndpoint.get("payMethods", "/customers/:id/payment-methods", {
      params: customer,
      success: Schema.Array(PayMethodView),
      error,
    }),
    HttpApiEndpoint.get("payMethodKeepers", "/payment-method-keepers", { success: Keepers, error }),
    /** Begins to keep a payment method for a customer: where it is given, which may be on a page of the processor. */
    HttpApiEndpoint.post("keepPayMethod", "/customers/:id/payment-methods", {
      params: customer,
      payload: Schema.Struct({ gateway: GatewayName }),
      success: Keeping,
      error,
    }),
    HttpApiEndpoint.post("preferPayMethod", "/customers/:id/payment-methods/:method/default", {
      params: payMethod,
      error,
    }),
    HttpApiEndpoint.patch("editPayMethod", "/customers/:id/payment-methods/:method", {
      params: payMethod,
      payload: PayMethodEdit,
      error,
    }),
    HttpApiEndpoint.delete("removePayMethod", "/customers/:id/payment-methods/:method", { params: payMethod, error }),
  )
  .annotate(NeedsOfStaff, "billing")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
