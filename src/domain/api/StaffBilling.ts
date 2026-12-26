/** Invoices, payments and credit, for staff. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { ProvidersHoldings } from "../Balances.ts";
import {
  BillableEdit,
  BillableEntry,
  BillableFilter,
  BillableInput,
  BillableOrder,
  BillablePlanning,
  BillableSums,
  BillableSumsFilter,
  BillableView,
  Payer,
  ProductOffer,
  ProductOfferFilter,
} from "../Billables.ts";
import { Consequences } from "../Consequences.ts";
import {
  CorrectionSummary,
  CorrectionSummaryFilter,
  CreditNoteInput,
  DebitNoteInput,
  StaffCorrectionEntry,
  StaffCorrectionFilter,
  StaffCorrectionSelection,
} from "../Corrections.ts";
import {
  CreditChange,
  CreditFilter,
  CreditHoldingFilter,
  CreditHoldings,
  CreditMove,
  CreditMoveFilter,
  CreditSums,
  StaffCreditEntryView,
} from "../Credit.ts";
import { Debtor, DebtorFilter, DebtorOrder, Reminder } from "../Debtors.ts";
import { Answer, DisputeEntry, DisputeFilter, DisputeView } from "../Disputes.ts";
import { NotFound, Refused, TooMany } from "../Errors.ts";
import { HoldInput } from "../Hold.ts";
import {
  ActivityId,
  BillableId,
  CorrectionId,
  CustomerId,
  DisputeId,
  InvoiceId,
  PayMethodId,
  PayoutRequestId,
  TransactionId,
} from "../Ids.ts";
import {
  Deferral,
  DueInvoicing,
  InvoiceEdit,
  InvoiceInput,
  InvoiceMerger,
  InvoiceOrder,
  InvoiceReplacement,
  InvoiceSplit,
  InvoiceSums,
  InvoiceSumsFilter,
  StaffInvoiceEntry,
  StaffInvoiceFilter,
  StaffInvoiceView,
  WayChoice,
  Withdrawal,
} from "../Invoices.ts";
import { ActivityEntry } from "../Logs.ts";
import { MethodLinkInput, MethodLinkView } from "../MethodLinks.ts";
import { GatewayName } from "../Modules.ts";
import { Page } from "../Page.ts";
import { PaymentLink } from "../PaymentLinks.ts";
import {
  MoneyIn,
  MoneyOut,
  Outcome,
  Keepers,
  Keeping,
  PayMethodEdit,
  PayMethodOrder,
  PayMethodView,
  ReceivedPayment,
  Refund,
  RefundOutcome,
  StaffInvoiceGathering,
  TransactionCorrection,
  TransactionEdit,
  TransactionEntry,
  TransactionFilter,
  TransactionSums,
  TransactionSumsFilter,
  TransactionView,
  WaysTried,
} from "../Payments.ts";
import { PayoutPayment, PayoutRefusal, PayoutRequestFilter, PayoutRequestView } from "../Payouts.ts";
import { DeliveryView } from "../Peppol.ts";
import { RenewalChoice, UpcomingRenewals } from "../Renewals.ts";
import { Refusals, some } from "../Several.ts";
import { InvoiceSimulation, MovedSuspension, MovedSuspensionFilter } from "../Simulation.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const limited = [...error, TooMany];
const invoice = { id: InvoiceId };
const invoices = some(InvoiceId);
/** What is done to each of several invoices. Those that were refused are left as they were. */
const several = { success: Refusals(InvoiceId), error };
const billables = Schema.Struct({ billables: some(BillableId) });
/** The same for billable items. */
const severalItems = { success: Refusals(BillableId), error };
const customer = { id: CustomerId };
const billable = { id: BillableId };
const payMethod = { id: CustomerId, method: PayMethodId };
const payoutRequest = { id: PayoutRequestId };

export class StaffBillingApi extends HttpApiGroup.make("staffBilling")
  .add(
    /** The invoices, the newest first. Of those that are unpaid it says how they are to be paid and what comes next. */
    HttpApiEndpoint.get("invoices", "/invoices", {
      query: StaffInvoiceFilter,
      success: InvoiceOrder.Part(StaffInvoiceEntry),
      error,
    }),
    /** How many invoices are unpaid, overdue, on hold or drafts, and what is owed for those that match. */
    HttpApiEndpoint.get("invoiceSums", "/invoice-sums", {
      query: InvoiceSumsFilter,
      success: InvoiceSums,
      error,
    }),
    /** Writes a draft. */
    HttpApiEndpoint.post("addInvoice", "/customers/:id/invoices", {
      params: customer,
      payload: InvoiceInput,
      success: InvoiceId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** An invoice with its lines, its payments, and whether it is held. */
    HttpApiEndpoint.get("invoice", "/invoices/:id", { params: invoice, success: StaffInvoiceView, error }),
    /**
     * What is done about an unpaid invoice on which day if nobody ever pays it, by the rules that hold and by those that
     * wait in the draft. It is only counted out: nobody gets a mail, and nothing is charged.
     */
    HttpApiEndpoint.get("simulateInvoice", "/invoices/:id/simulation", {
      params: invoice,
      success: InvoiceSimulation,
      error,
    }),
    /**
     * The unpaid invoices whose services the draft of the rules would have suspended on another day, or not at all, the
     * newest first.
     */
    HttpApiEndpoint.get("movedSuspensions", "/moved-suspensions", {
      query: MovedSuspensionFilter,
      success: Page(MovedSuspension),
      error,
    }),
    /** What has happened to the invoice, the latest first: attempts to pay it, and what staff and wsctl did with it. */
    HttpApiEndpoint.get("invoiceLog", "/invoices/:id/log", {
      params: invoice,
      query: { before: Schema.optionalKey(ActivityId) },
      success: Page(ActivityEntry),
      error,
    }),
    /** How the invoice and its credit and debit notes went through Peppol. */
    HttpApiEndpoint.get("deliveries", "/invoices/:id/deliveries", {
      params: invoice,
      success: Schema.Array(DeliveryView),
      error,
    }),
    /** Changes a draft, or a proforma that is not paid. */
    HttpApiEndpoint.put("editInvoice", "/invoices/:id", { params: invoice, payload: InvoiceEdit, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /**
     * Issues a draft, which gets its number. If the operator wants that, it is a proforma until it is paid, and can
     * still change.
     */
    HttpApiEndpoint.post("issueInvoice", "/invoices/:id/issue", {
      params: invoice,
      /** Whether the customer gets it by mail. */
      payload: Schema.Struct({ announce: Schema.Boolean }),
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Writes a draft with the same lines. */
    HttpApiEndpoint.post("copyInvoice", "/invoices/:id/copies", {
      params: invoice,
      success: InvoiceId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Issues an invoice as it should have been, and takes the old one back with a credit note. */
    HttpApiEndpoint.post("replaceInvoice", "/invoices/:id/replacements", {
      params: invoice,
      payload: InvoiceReplacement,
      success: InvoiceId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Moves lines of a draft to a draft of their own. */
    HttpApiEndpoint.post("splitInvoice", "/invoices/:id/parts", {
      params: invoice,
      payload: InvoiceSplit,
      success: InvoiceId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Issues one invoice in place of several that are unpaid. */
    HttpApiEndpoint.post("mergeInvoices", "/customers/:id/merged-invoices", {
      params: customer,
      payload: InvoiceMerger,
      success: InvoiceId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Asks for one payment of several invoices, which all stay. */
    HttpApiEndpoint.post("gatherInvoices", "/customers/:id/joint-payments", {
      params: customer,
      payload: StaffInvoiceGathering,
      success: PaymentLink,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** The work that goes on invoices, also what was on one already. What nobody has decided on comes first. */
    HttpApiEndpoint.get("billables", "/billables", {
      query: BillableFilter,
      success: BillableOrder.Part(BillableEntry),
      error,
    }),
    /** How much of such work is not planned, planned or invoiced, what it comes to, and who noted any of it. */
    HttpApiEndpoint.get("billableSums", "/billable-sums", { query: BillableSumsFilter, success: BillableSums, error }),
    /** Who pays for work that is about to be noted: in which currency, with which taxes, and when they get an invoice. */
    HttpApiEndpoint.get("payer", "/customers/:id/payer", { params: customer, success: Payer, error }),
    /** Notes work that is to be on an invoice of the customer. */
    HttpApiEndpoint.post("addBillable", "/customers/:id/billables", {
      params: customer,
      payload: BillableInput,
      success: BillableId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Work that will be on an invoice, or is: its next days, and the invoices that it was on. */
    HttpApiEndpoint.get("billable", "/billables/:id", { params: billable, success: BillableView, error }),
    /** Changes work for the invoices that follow. Those that it was on stay as they are. */
    HttpApiEndpoint.put("editBillable", "/billables/:id", { params: billable, payload: BillableEdit, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** Has work not be invoiced any more. The invoices that it was on stay as they are, and it can be planned again. */
    HttpApiEndpoint.delete("stopBillable", "/billables/:id/plan", { params: billable, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** Deletes work that is on no invoice yet. */
    HttpApiEndpoint.delete("removeBillable", "/billables/:id", { params: billable, error }).annotate(
      NeedsOfStaff,
      "billing.delete",
    ),
    /** Deletes several billable items that are on no invoice yet. */
    HttpApiEndpoint.post("removeBillables", "/billable-removals", { payload: billables, ...severalItems }).annotate(
      NeedsOfStaff,
      "billing.delete",
    ),
    /** Invoices several billable items at once, whatever is planned, with one invoice for each customer. */
    HttpApiEndpoint.post("invoiceBillables", "/billable-invoices", { payload: billables, ...severalItems }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** Has several billable items be invoiced on a day, or with the next invoice of their customers. */
    HttpApiEndpoint.post("planBillables", "/billable-plans", { payload: BillablePlanning, ...severalItems }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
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
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Invoices at once what the daily work would invoice today. */
    HttpApiEndpoint.post("invoiceDue", "/customers/:id/due-invoices", {
      params: customer,
      payload: DueInvoicing,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Deletes a draft as if it had never been written. An invoice that was issued stays. */
    HttpApiEndpoint.delete("removeDraft", "/invoices/:id", { params: invoice, error }).annotate(
      NeedsOfStaff,
      "billing.delete",
    ),
    /** Cancels an invoice that is not paid. */
    HttpApiEndpoint.post("cancelInvoice", "/invoices/:id/cancellation", {
      params: invoice,
      payload: Withdrawal,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Takes back chosen lines of an invoice that was issued, or parts of them. */
    HttpApiEndpoint.post("addCreditNote", "/invoices/:id/credit-notes", {
      params: invoice,
      payload: CreditNoteInput,
      success: CorrectionId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Adds something to an invoice that was issued. */
    HttpApiEndpoint.post("addDebitNote", "/invoices/:id/debit-notes", {
      params: invoice,
      payload: DebitNoteInput,
      success: CorrectionId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** The credit notes and debit notes, the newest first. */
    HttpApiEndpoint.get("corrections", "/corrections", {
      query: StaffCorrectionFilter,
      success: Page(StaffCorrectionEntry),
      error,
    }),
    /** How many credit notes and debit notes there are, from which years, and who has issued them. */
    HttpApiEndpoint.get("correctionSummary", "/correction-summary", {
      query: CorrectionSummaryFilter,
      success: CorrectionSummary,
      error,
    }),
    /** All credit notes and debit notes that match, as a CSV file. */
    HttpApiEndpoint.get("correctionFile", "/correction-file", {
      query: StaffCorrectionSelection,
      success: HttpApiSchema.StreamUint8Array({ contentType: "text/csv" }),
      error,
    }),
    /** Gives the customer more time to pay. */
    HttpApiEndpoint.put("deferInvoice", "/invoices/:id/due-day", {
      params: invoice,
      payload: Deferral,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Chooses the payment provider through which the invoice is paid and charged. */
    HttpApiEndpoint.put("chooseWay", "/invoices/:id/way", { params: invoice, payload: WayChoice, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** Leaves an unpaid invoice alone: it is not reminded of, charged or fined. */
    HttpApiEndpoint.put("holdInvoice", "/invoices/:id/hold", { params: invoice, payload: HoldInput, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** Lets reminders and fees go on for an invoice that was held. */
    HttpApiEndpoint.delete("releaseInvoice", "/invoices/:id/hold", { params: invoice, error }).annotate(
      NeedsOfStaff,
      "billing.delete",
    ),
    /** Sends the invoice again, or the receipt if it is paid. */
    HttpApiEndpoint.post("resendInvoice", "/invoices/:id/mails", { params: invoice, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** The customers with overdue invoices, those who have been late for longest first. */
    HttpApiEndpoint.get("debtors", "/debtors", { query: DebtorFilter, success: DebtorOrder.Part(Debtor), error }),
    /** Reminds the customers of some unpaid invoices. Each gets one mail about all of theirs. */
    HttpApiEndpoint.post("remind", "/reminders", {
      payload: Schema.Struct({ invoices, ...Reminder.fields }),
      ...several,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Sends nothing. It says what such reminders would bring with them. */
    HttpApiEndpoint.post("foreseeReminders", "/reminders/consequences", {
      payload: Schema.Struct({ invoices, ...Reminder.fields }),
      success: Consequences,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Sends the mails of several invoices again, one mail for each. */
    HttpApiEndpoint.post("resendSeveral", "/invoice-mails", {
      payload: Schema.Struct({ invoices }),
      ...several,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Gives more time to pay several invoices. */
    HttpApiEndpoint.post("deferSeveral", "/invoice-deferrals", {
      payload: Schema.Struct({ invoices, ...Deferral.fields }),
      ...several,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Notes for several invoices that their payment is under way, or that they were handed over to collection. */
    HttpApiEndpoint.post("holdSeveral", "/invoice-holds", {
      payload: Schema.Struct({ invoices, hold: HoldInput }),
      ...several,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Cancels several invoices that are not paid, all for one reason. */
    HttpApiEndpoint.post("cancelSeveral", "/invoice-cancellations", {
      payload: Schema.Struct({ invoices, ...Withdrawal.fields }),
      ...several,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Enters a payment that has arrived, such as a bank transfer. */
    HttpApiEndpoint.post("addPayment", "/invoices/:id/payments", {
      params: invoice,
      payload: ReceivedPayment,
      success: TransactionId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Changes nothing. It says what such a payment would bring with it. */
    HttpApiEndpoint.post("foreseePayment", "/invoices/:id/payments/consequences", {
      params: invoice,
      payload: ReceivedPayment,
      success: Consequences,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Charges a kept payment method of the customer, and answers what came of it. */
    HttpApiEndpoint.post("charge", "/invoices/:id/charges", {
      params: invoice,
      payload: Schema.Struct({ payMethodId: PayMethodId }),
      success: Outcome,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Pays with the credit of the customer, as far as it goes. */
    HttpApiEndpoint.post("payFromCredit", "/invoices/:id/credit", { params: invoice, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** The payments and refunds, the newest first. */
    HttpApiEndpoint.get("transactions", "/transactions", {
      query: TransactionFilter,
      success: Page(TransactionEntry),
      error,
    }),
    /** What came in and went out of the money that matches, for each currency by itself. */
    HttpApiEndpoint.get("transactionSums", "/transaction-sums", {
      query: TransactionSumsFilter,
      success: Schema.Array(TransactionSums),
      error,
    }),
    /** A payment or a refund, and to what it went. */
    HttpApiEndpoint.get("transaction", "/transactions/:id", {
      params: { id: TransactionId },
      success: TransactionView,
      error,
    }),
    /** Changes what was entered by hand of a payment or a refund. */
    HttpApiEndpoint.put("editTransaction", "/transactions/:id", {
      params: { id: TransactionId },
      payload: TransactionEdit,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /**
     * Puts right what staff have noted of a payment, or of money that was paid to the customer. If it was another amount or
     * for something else, it is taken out of the books and noted anew, and both stay there. The answer is the entry that
     * counts from now on.
     */
    HttpApiEndpoint.post("correctTransaction", "/transactions/:id/corrections", {
      params: { id: TransactionId },
      payload: TransactionCorrection,
      success: TransactionId,
      error,
    }).annotate(NeedsOfStaff, "billing.refunds"),
    /** Changes nothing. It says what such a correction would bring with it. */
    HttpApiEndpoint.post("foreseeCorrection", "/transactions/:id/corrections/consequences", {
      params: { id: TransactionId },
      payload: TransactionCorrection,
      success: Consequences,
      error,
    }).annotate(NeedsOfStaff, "billing.refunds"),
    /** Notes money that has arrived, for several invoices or for none. */
    HttpApiEndpoint.post("receiveMoney", "/customers/:id/payments", {
      params: customer,
      payload: MoneyIn,
      success: TransactionId,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Notes money that was paid to the customer for no invoice. */
    HttpApiEndpoint.post("payMoneyOut", "/customers/:id/payouts", {
      params: customer,
      payload: MoneyOut,
      success: TransactionId,
      error,
    }).annotate(NeedsOfStaff, "billing.refunds"),
    /**
     * Pays back a payment or a part of it, turns it into credit, or notes that it was paid back otherwise. The answer
     * says whether that is booked already.
     */
    HttpApiEndpoint.post("refund", "/transactions/:id/refunds", {
      params: { id: TransactionId },
      payload: Refund,
      success: RefundOutcome,
      error,
    }).annotate(NeedsOfStaff, "billing.refunds"),
    /** Takes money out of the books that never moved. The invoices that it paid are owed again. */
    HttpApiEndpoint.post("strikePayment", "/transactions/:id/strikes", {
      params: { id: TransactionId },
      error,
    }).annotate(NeedsOfStaff, "billing.refunds"),
    /** The payments that somebody has disputed at their bank, the newest first. */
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
    /** The requests of customers to have money sent to their bank account, the newest first. */
    HttpApiEndpoint.get("payoutRequests", "/payout-requests", {
      query: PayoutRequestFilter,
      success: Page(PayoutRequestView),
      error,
    }),
    /** Such a request, with the bank account. */
    HttpApiEndpoint.get("payoutRequest", "/payout-requests/:id", {
      params: payoutRequest,
      success: PayoutRequestView,
      error,
    }),
    /** Books what staff have sent themselves. The customer gets a mail. */
    HttpApiEndpoint.post("payRequest", "/payout-requests/:id/payment", {
      params: payoutRequest,
      payload: PayoutPayment,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Declines a request. The customer has the credit or the commission again, and gets a mail with the reason. */
    HttpApiEndpoint.post("declineRequest", "/payout-requests/:id/refusal", {
      params: payoutRequest,
      payload: PayoutRefusal,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /**
     * What the payment providers hold, as they told it within the last quarter of an hour, and which payments and
     * disputes keep it there. A provider that does not answer has what it told before, with the reason.
     */
    HttpApiEndpoint.get("balances", "/balances", { success: ProvidersHoldings, error }).annotate(
      NeedsOfStaff,
      "billing.balances",
    ),
    /** Asks the payment providers for their balances now. */
    HttpApiEndpoint.post("refreshBalances", "/balances/refresh", { error }).annotate(NeedsOfStaff, "billing.balances"),
    /** The customers who have credit, with what gave it to them and what takes it next. */
    HttpApiEndpoint.get("creditHoldings", "/credit", { query: CreditHoldingFilter, success: CreditHoldings, error }),
    /** What the credit of all customers comes to, and what this month has brought and taken. */
    HttpApiEndpoint.get("creditSums", "/credit-sums", { success: CreditSums, error }),
    /** The changes of the credit of all customers, the newest first. */
    HttpApiEndpoint.get("creditMoves", "/credit-changes", {
      query: CreditMoveFilter,
      success: Page(CreditMove),
      error,
    }),
    /** The changes of the credit of a customer, the newest first. */
    HttpApiEndpoint.get("credit", "/customers/:id/credit", {
      params: customer,
      query: CreditFilter,
      success: Page(StaffCreditEntryView),
      error,
    }),
    /** Gives a customer credit, takes some of it, or has them pay for it. If there is an invoice for it, it is told. */
    HttpApiEndpoint.post("adjustCredit", "/customers/:id/credit", {
      params: customer,
      payload: CreditChange,
      success: Schema.NullOr(InvoiceId),
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Changes nothing. It says what such a change of the credit would bring with it. */
    HttpApiEndpoint.post("foreseeCredit", "/customers/:id/credit/consequences", {
      params: customer,
      payload: CreditChange,
      success: Consequences,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** The payment methods that are kept for a customer. */
    HttpApiEndpoint.get("payMethods", "/customers/:id/payment-methods", {
      params: customer,
      success: Schema.Array(PayMethodView),
      error,
    }),
    /** The ways to pay that are in use, in the order in which customers see them, with what keeps any from a customer. */
    HttpApiEndpoint.get("waysToPay", "/customers/:id/ways-to-pay", { params: customer, success: WaysTried, error }),
    /** The payment providers with which a payment method can be kept for a customer. */
    HttpApiEndpoint.get("payMethodKeepers", "/customers/:id/payment-method-keepers", {
      params: customer,
      success: Keepers,
      error,
    }),
    /** Begins to keep a payment method for a customer: where it is given, which may be on a page of the processor. */
    HttpApiEndpoint.post("keepPayMethod", "/customers/:id/payment-methods", {
      params: customer,
      payload: Schema.Struct({ gateway: GatewayName }),
      success: Keeping,
      error: limited,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** What a customer can be asked for with a link to leave a payment method, and the link that is good already. */
    HttpApiEndpoint.get("methodLink", "/customers/:id/method-link", {
      params: customer,
      success: MethodLinkView,
      error,
    }),
    /**
     * Sends somebody of the account a mail with a link, with which they leave a payment method without signing in. A
     * link that was sent before is good no more.
     */
    HttpApiEndpoint.post("sendMethodLink", "/customers/:id/method-link", {
      params: customer,
      payload: MethodLinkInput,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Takes the link back that is good. */
    HttpApiEndpoint.delete("withdrawMethodLink", "/customers/:id/method-link", { params: customer, error }).annotate(
      NeedsOfStaff,
      "billing.change",
    ),
    /** Decides in which order the payment methods of a customer are charged. */
    HttpApiEndpoint.put("arrangePayMethods", "/customers/:id/payment-methods/order", {
      params: customer,
      payload: PayMethodOrder,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Changes the name of a payment method, its billing address, or until when its card is valid. */
    HttpApiEndpoint.patch("editPayMethod", "/customers/:id/payment-methods/:method", {
      params: payMethod,
      payload: PayMethodEdit,
      error,
    }).annotate(NeedsOfStaff, "billing.change"),
    /** Forgets a payment method, here and at the payment provider. */
    HttpApiEndpoint.delete("removePayMethod", "/customers/:id/payment-methods/:method", {
      params: payMethod,
      error,
    }).annotate(NeedsOfStaff, "billing.delete"),
  )
  .annotate(AreaOfStaff, "billing")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
