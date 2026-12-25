/** The invoices of the account, and how the customer pays them. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { Positive } from "../Amount.ts";
import { BankTransfer } from "../BankTransfers.ts";
import { CalendarDate } from "../CalendarDate.ts";
import {
  OwnCorrectionEntry,
  OwnCorrectionFilter,
  OwnCorrectionSelection,
  OwnCorrectionSummary,
  OwnCorrectionView,
} from "../Corrections.ts";
import {
  CreditSelection,
  CreditSummary,
  OwnCreditEntry,
  OwnCreditFilter,
  OwnCreditPurchase,
  PurchasedCredit,
} from "../Credit.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { CorrectionId, InvoiceId, JointPaymentId, OrderId, PayableId, PayMethodId, PayoutRequestId } from "../Ids.ts";
import {
  JointPaymentView,
  Owed,
  OwnInvoiceEntry,
  OwnInvoiceFilter,
  OwnInvoiceSelection,
  OwnInvoiceSummary,
  OwnInvoiceView,
  Scheduled,
} from "../Invoices.ts";
import { GatewayName } from "../Modules.ts";
import { Objection } from "../Objections.ts";
import { Page } from "../Page.ts";
import { PaymentLink, PaymentLinkInput } from "../PaymentLinks.ts";
import {
  Checkout,
  InvoiceGathering,
  Keepers,
  Keeping,
  KeepingWishes,
  Outcome,
  PayMethodEdit,
  PayMethodOrder,
  PayMethodView,
  Charging,
  OwnCharge,
  OwnChargeFilter,
  OwnCharging,
  WayToPay,
} from "../Payments.ts";
import { PayoutWish } from "../Payouts.ts";
import { MadeTicket } from "../Support.ts";
import { AreaOfCustomer, Confirmed, CustomerAccess, NeedsOfCustomer, VisitorAccess } from "./Access.ts";
import { UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const invoice = { id: InvoiceId };
const payable = { id: PayableId };
const transfer = { ...payable, gateway: GatewayName };
/** How much the credit of the account pays first, so that this way pays only the rest. */
const credit = Schema.optionalKey(Positive);
const payMethod = { id: PayMethodId };

export class BillingApi extends HttpApiGroup.make("billing")
  .add(
    /** The invoices of the account, the newest first. */
    HttpApiEndpoint.get("invoices", "/invoices", { query: OwnInvoiceFilter, success: Page(OwnInvoiceEntry), error }),
    /** By what that list can be narrowed down, with the credit and what was paid this year. */
    HttpApiEndpoint.get("invoiceSummary", "/invoices/summary", { success: OwnInvoiceSummary, error }),
    /** The same list for a spreadsheet, all of it at once. */
    HttpApiEndpoint.get("invoicesFile", "/invoices/file", {
      query: OwnInvoiceSelection,
      success: HttpApiSchema.StreamUint8Array({ contentType: "text/csv" }),
      error,
    }),
    /**
     * What comes next by itself: the invoices that will be issued for what renews itself, and what is charged or due.
     * It holds the services and the domains that whoever asks may see.
     */
    HttpApiEndpoint.get("scheduled", "/scheduled-payments", { success: Schema.Array(Scheduled), error }),
    /** What is to be paid, with what is charged by itself and when, and what is suspended if nobody pays. */
    HttpApiEndpoint.get("owed", "/owed-invoices", { success: Owed, error }),
    /** An invoice with its lines, its payments, the ways to pay it, and what comes next if nobody does. */
    HttpApiEndpoint.get("invoice", "/invoices/:id", { params: invoice, success: OwnInvoiceView, error }),
    /** The credit notes and debit notes to them, and money that went back without one, the latest first. */
    HttpApiEndpoint.get("corrections", "/corrections", {
      query: OwnCorrectionFilter,
      success: Page(OwnCorrectionEntry),
      error,
    }),
    /** What the credit notes, the debit notes and the refunds of this year come to. */
    HttpApiEndpoint.get("correctionSummary", "/corrections/summary", { success: OwnCorrectionSummary, error }),
    /** The same list for a spreadsheet, all of it at once. */
    HttpApiEndpoint.get("correctionsFile", "/corrections/file", {
      query: OwnCorrectionSelection,
      success: HttpApiSchema.StreamUint8Array({ contentType: "text/csv" }),
      error,
    }),
    /** A credit note or debit note with its lines, and what it changed about its invoice. */
    HttpApiEndpoint.get("correction", "/corrections/:id", {
      params: { id: CorrectionId },
      success: OwnCorrectionView,
      error,
    }),
    /** Has several unpaid invoices be paid at once. Answers with what is to be paid for them. */
    HttpApiEndpoint.post("gatherInvoices", "/joint-payments", {
      payload: InvoiceGathering,
      success: JointPaymentId,
      error: limited,
    }).annotate(NeedsOfCustomer, "billing"),
    /** Several invoices that are paid at once. */
    HttpApiEndpoint.get("jointPayment", "/joint-payments/:id", {
      params: { id: JointPaymentId },
      success: JointPaymentView,
      error,
    }),
    /** Begins a payment with a processor, of an invoice or of several at once. */
    HttpApiEndpoint.post("checkOut", "/payables/:id/checkouts", {
      params: payable,
      payload: Schema.Struct({
        gateway: GatewayName,
        credit,
        /** The order that the invoice is the first payment of, if they are to come back to that and not to the invoice. */
        order: Schema.optionalKey(OrderId),
      }),
      success: Checkout,
      error: limited,
    }).annotate(NeedsOfCustomer, "billing"),
    /** Where the customer sends the money who pays by transfer, how much, and what to write on it. */
    HttpApiEndpoint.get("transfer", "/payables/:id/transfers/:gateway", {
      params: transfer,
      success: BankTransfer,
      error,
    }),
    /**
     * Announces that the money is on its way. For some days the invoices are left alone, and nobody can pay them another
     * time. The operator sets how many days, and they are given once for each invoice.
     */
    HttpApiEndpoint.post("announceTransfer", "/payables/:id/transfers/:gateway", {
      params: transfer,
      error: limited,
    }).annotate(NeedsOfCustomer, "billing"),
    /**
     * Moves the next automatic charge of an invoice to another day. `movable` of the invoice has the days that there are
     * to choose from. The first of them is the one on which it would be by itself.
     */
    HttpApiEndpoint.put("moveCharge", "/invoices/:id/charge-day", {
      params: invoice,
      payload: Schema.Struct({ on: CalendarDate }),
      error: limited,
    }).annotate(NeedsOfCustomer, "billing"),
    /**
     * Says what is wrong with an invoice. That opens a ticket with the department that `objecting` of the invoice names,
     * and until the day that stands there the customer gets no reminders and is not charged. Each invoice can be objected
     * to once: what comes after that is said in the ticket.
     */
    HttpApiEndpoint.post("object", "/invoices/:id/objections", {
      params: invoice,
      payload: withFiles(Objection),
      success: MadeTicket,
      error,
    })
      .middleware(UploadLimit)
      .annotate(NeedsOfCustomer, "billing"),
    /**
     * Makes a link with which somebody else pays invoices of the account without signing in. It is good for the days
     * that are asked for, and as long as anything is left to pay. Whoever has it sees these invoices and nothing else.
     */
    HttpApiEndpoint.post("sharePayment", "/payment-links", {
      payload: PaymentLinkInput,
      success: PaymentLink,
      error: limited,
    }).annotate(NeedsOfCustomer, "billing"),
    /** Takes such a link back, so that nobody can pay or see anything with it any more. */
    HttpApiEndpoint.delete("withdrawPaymentLink", "/payment-links/:id", {
      params: { id: JointPaymentId },
      error,
    }).annotate(NeedsOfCustomer, "billing"),
    /** Takes the announcement back, so that the invoices can be paid in another way. */
    HttpApiEndpoint.delete("withdrawTransfer", "/payables/:id/transfers/:gateway", {
      params: transfer,
      error: limited,
    }).annotate(NeedsOfCustomer, "billing"),
    /**
     * Whether what the customer pays by scanning a code is paid. A page asks it again and again while it shows the
     * code, and wsctl asks the payment provider now and then.
     */
    HttpApiEndpoint.get("scanned", "/payables/:id/scans/:gateway", {
      params: { ...payable, gateway: GatewayName },
      success: Schema.Struct({ isPaid: Schema.Boolean }),
      error,
    }),
    /**
     * Pays with a kept payment method. The answer says whether the payment is booked already. If not, the payment
     * provider tells later.
     */
    HttpApiEndpoint.post("pay", "/payables/:id/payments", {
      params: payable,
      payload: Schema.Struct({ payMethodId: PayMethodId, credit }),
      success: Outcome,
      error: limited,
    }).annotate(NeedsOfCustomer, "billing"),
    /** Pays with the credit of the account, as far as it goes. */
    HttpApiEndpoint.post("payFromCredit", "/payables/:id/credit", { params: payable, error }).annotate(
      NeedsOfCustomer,
      "billing",
    ),
    /** Each change of the credit of the account, the latest first, with the credit that there was after it. */
    HttpApiEndpoint.get("credit", "/credit", { query: OwnCreditFilter, success: Page(OwnCreditEntry), error }),
    /** The credit of the account now, what this year has brought, and how much can be bought in which ways. */
    HttpApiEndpoint.get("creditSummary", "/credit/summary", { success: CreditSummary, error }),
    /** The same list as a file for a spreadsheet (CSV), all of it at once. */
    HttpApiEndpoint.get("creditFile", "/credit/file", {
      query: CreditSelection,
      success: HttpApiSchema.StreamUint8Array({ contentType: "text/csv" }),
      error,
    }),
    /**
     * Buys credit with an invoice, and pays it at once if a way to pay is named. The answer says what is left to do.
     * If the payment does not go through, the invoice stays, and can be paid like any other.
     */
    HttpApiEndpoint.post("buyCredit", "/credit", {
      payload: OwnCreditPurchase,
      success: PurchasedCredit,
      error: limited,
    }).annotate(NeedsOfCustomer, "billing"),
    /** Asks for some of the credit to be sent to a bank account. It is taken at once; staff send it, and the customer gets a mail. */
    HttpApiEndpoint.post("requestPayout", "/credit/payout-requests", { payload: PayoutWish, error: limited })
      .annotate(NeedsOfCustomer, "billing")
      .middleware(Confirmed),
    /** Withdraws such a request that staff have not dealt with. The credit is there again. */
    HttpApiEndpoint.delete("withdrawPayout", "/credit/payout-requests/:id", {
      params: { id: PayoutRequestId },
      error,
    }).annotate(NeedsOfCustomer, "billing"),
    /** The payment methods that are kept for the account, in the order in which they are charged. */
    HttpApiEndpoint.get("payMethods", "/payment-methods", { success: Schema.Array(PayMethodView), error }),
    /** Decides in which order the payment methods are charged. If one is declined, the next one is charged. */
    HttpApiEndpoint.put("arrangePayMethods", "/payment-methods/order", { payload: PayMethodOrder, error }).annotate(
      NeedsOfCustomer,
      "billing",
    ),
    /** How the invoices of the account are paid by themselves. */
    HttpApiEndpoint.get("charging", "/charging", { success: OwnCharging, error }),
    /** Decides whether credit pays invoices by itself, whether and up to which amount they are charged, and what is done before and after. */
    HttpApiEndpoint.put("chooseCharging", "/charging", { payload: Charging, error }).annotate(
      NeedsOfCustomer,
      "billing",
    ),
    /** What was charged to payment methods and what was declined, the latest first. */
    HttpApiEndpoint.get("charges", "/charges", { query: OwnChargeFilter, success: Page(OwnCharge), error }),
    /** Changes the name of a payment method, its billing address, or until when its card is valid. */
    HttpApiEndpoint.patch("editPayMethod", "/payment-methods/:id", {
      params: payMethod,
      payload: PayMethodEdit,
      error,
    }).annotate(NeedsOfCustomer, "billing"),
    /** Forgets a payment method, here and at the payment provider. */
    HttpApiEndpoint.delete("removePayMethod", "/payment-methods/:id", { params: payMethod, error }).annotate(
      NeedsOfCustomer,
      "billing",
    ),
    /** The payment providers with which a payment method can be kept. */
    HttpApiEndpoint.get("payMethodKeepers", "/payment-method-keepers", { success: Keepers, error }),
    /** Begins to keep a payment method without paying: where the customer gives it. It gets what is wished for it then. */
    HttpApiEndpoint.post("keepPayMethod", "/payment-methods", {
      payload: Schema.Struct({ gateway: GatewayName, wishes: Schema.optionalKey(KeepingWishes) }),
      success: Keeping,
      error: limited,
    }).annotate(NeedsOfCustomer, "billing"),
  )
  .annotate(AreaOfCustomer, "billing")
  .middleware(CustomerAccess) {}

/** The ways to pay for an order, also for somebody who has no account yet. */
export class GatewaysApi extends HttpApiGroup.make("gateways")
  .add(
    /** The ways to pay that can be chosen for an order. */
    HttpApiEndpoint.get("list", "/gateways", { success: Schema.Array(WayToPay), error }),
  )
  .middleware(VisitorAccess) {}
