/** The credit of a customer: how it changes, and why. */
import { Array, Schema, Struct } from "effect";

import { Amount, Positive } from "./Amount.ts";
import { CalendarDate, Year } from "./CalendarDate.ts";
import { CreditEntryId, CustomerId, InvoiceId, PayMethodId } from "./Ids.ts";
import { GatewayName } from "./Modules.ts";
import { Money } from "./Money.ts";
import { ordering } from "./Page.ts";
import { Checkout, PaidBy, WaysToPay } from "./Payments.ts";
import { OwnPayouts } from "./Payouts.ts";
import { Purchases } from "./Purchases.ts";
import { CustomerName } from "./Reference.ts";
import { CurrencyCode, Line, OptionalLine } from "./Text.ts";

const Invoice = { invoice: Schema.String };

/** What staff give credit for. */
export const CreditCause = Schema.Literals(["compensation", "goodwill", "promotion", "correction"]);
export type CreditCause = typeof CreditCause.Type;

/** Why credit changed. */
export const CreditReason = Schema.TaggedUnion({
  /** It pays for an invoice. */
  Applied: Invoice,
  Overpaid: Invoice,
  FundsAdded: Invoice,
  /** What an invoice held when it was withdrawn or became cheaper. */
  InvoiceCancelled: Invoice,
  InvoiceReduced: Invoice,
  /** Money arrived for no invoice, or more than its invoices needed. */
  Received: { payment: Schema.String },
  /** It was paid to the customer. */
  PaidOut: { payment: Schema.String },
  /** A payment was turned into credit instead of being paid back. */
  PaymentCredited: { payment: Schema.String },
  /** What was paid for an order that staff have withdrawn. */
  OrderWithdrawn: { order: Schema.String },
  /** Money was paid back that had become credit. */
  RefundTaken: { refund: Schema.String },
  /** A payment whose money had become credit turned out to be none, or one whose money was taken from it. */
  PaymentStruck: { payment: Schema.String },
  /** Money was paid back whose credit was spent already. */
  WrittenOff: { refund: Schema.String },
  /** Time paid for that a cheaper plan does not need. */
  Downgraded: { service: Schema.String },
  Commission: {},
  /** It waits to be sent to the bank account of the customer, or was sent there. */
  PayoutRequested: {},
  /** It was not sent after all. */
  PayoutReturned: {},
  /** It was there in another system before. */
  Imported: {},
  /** In the words of the staff. */
  Adjusted: { note: Schema.String },
});
export type CreditReason = typeof CreditReason.Type;

/** Under what somebody looks for a change of their credit. */
export const CreditKind = Schema.Literals([
  "bought",
  "used",
  /** Money that arrived without an invoice that needed it. */
  "received",
  /** What invoices and services gave back. */
  "returned",
  "commission",
  /** Money that went to the customer. */
  "paidOut",
  "adjusted",
]);
export type CreditKind = typeof CreditKind.Type;

const kinds: Readonly<Record<CreditReason["_tag"], CreditKind>> = {
  Applied: "used",
  Overpaid: "received",
  FundsAdded: "bought",
  InvoiceCancelled: "returned",
  InvoiceReduced: "returned",
  Received: "received",
  PaidOut: "paidOut",
  PaymentCredited: "returned",
  OrderWithdrawn: "returned",
  RefundTaken: "paidOut",
  PaymentStruck: "adjusted",
  WrittenOff: "adjusted",
  Downgraded: "returned",
  Commission: "commission",
  PayoutRequested: "paidOut",
  PayoutReturned: "paidOut",
  Imported: "adjusted",
  Adjusted: "adjusted",
};

export const kindOf = ({ _tag }: CreditReason): CreditKind => kinds[_tag];

/** The reasons of a kind. */
export const reasonsOf = (kind: CreditKind): ReadonlyArray<CreditReason["_tag"]> =>
  Array.filter(Struct.keys(kinds), (reason) => kinds[reason] === kind);

/** Where credit can come from. Nobody gets any by using it. */
export const CreditSource = Schema.Literals(["bought", "received", "returned", "commission", "paidOut", "adjusted"]);
export type CreditSource = typeof CreditSource.Type;

/** A change of the credit. */
const CreditEntry = Schema.Struct({
  id: CreditEntryId,
  /** Negative if credit was used or taken. */
  amount: Money,
  reason: CreditReason,
  createdAt: Schema.DateTimeUtc,
});

/** A change of the credit as the customer sees it. */
export const OwnCreditEntry = Schema.Struct({
  ...CreditEntry.fields,
  /** The credit that there was after it. */
  balance: Money,
  /** The invoice that gave or took it, and what that is about. */
  invoice: Schema.NullOr(Schema.Struct({ id: InvoiceId, number: Schema.String, about: Purchases })),
  /** With what credit was bought. */
  paidBy: Schema.NullOr(PaidBy),
});
export type OwnCreditEntry = typeof OwnCreditEntry.Type;

/** By what the list of the changes can be narrowed down. */
export const CreditSelection = Schema.Struct({
  kind: Schema.optionalKey(CreditKind),
  /** A part of the number of an invoice, of what it is about, or of what stands beside the change. */
  search: Schema.optionalKey(OptionalLine),
  /** The year in which it changed. */
  year: Schema.optionalKey(Year),
});
export type CreditSelection = typeof CreditSelection.Type;

export const OwnCreditFilter = Schema.Struct({
  ...CreditSelection.fields,
  before: Schema.optionalKey(CreditEntryId),
});
export type OwnCreditFilter = typeof OwnCreditFilter.Type;

/** The columns of the list as a file. */
export const CreditColumn = Schema.Literals(["day", "kind", "contents", "invoice", "amount", "credit"]);
export type CreditColumn = typeof CreditColumn.Type;

/** How much credit the customer can buy now, in the currency of their account. */
export const CreditOffer = Schema.Struct({
  minimum: Schema.NullOr(Amount),
  /** What the operator allows at once, or less if the balance would become too high. */
  maximum: Schema.NullOr(Amount),
  /** Amounts that the operator proposes, as far as they are allowed now. */
  steps: Schema.Array(Amount),
  /** Only who has an active order can buy any, and the customer has none. */
  lacksOrder: Schema.Boolean,
  ways: WaysToPay,
});
export type CreditOffer = typeof CreditOffer.Type;

/** The credit that there is now, how it came about, and how much can be added. */
export const CreditSummary = Schema.Struct({
  balance: Money,
  /** What was bought, used and earned in this year. None of them is negative. */
  bought: Money,
  used: Money,
  commission: Money,
  /** The balance up to which customers can buy credit, if there is one. */
  limit: Schema.NullOr(Money),
  /** The years in which it changed, the latest first. */
  years: Schema.Array(Year),
  offer: CreditOffer,
  /** What can be sent to a bank account, and what waits to be sent. */
  payouts: OwnPayouts,
});
export type CreditSummary = typeof CreditSummary.Type;

/** A change of the credit as staff see it. */
export const StaffCreditEntryView = Schema.Struct({
  ...CreditEntry.fields,
  /** The invoice that gave or took it. */
  invoiceId: Schema.NullOr(InvoiceId),
  /** The administrator who changed it. */
  admin: Schema.NullOr(Schema.String),
});
export type StaffCreditEntryView = typeof StaffCreditEntryView.Type;

export const CreditFilter = Schema.Struct({ before: Schema.optionalKey(CreditEntryId) });
export type CreditFilter = typeof CreditFilter.Type;

/** By what staff narrow down whose credit they look at. */
const narrowing = {
  /** A part of the name of a customer, or of what the credit is there for. */
  search: Schema.optionalKey(OptionalLine),
  currency: Schema.optionalKey(CurrencyCode),
};

/** A change of the credit of some customer. */
export const CreditMove = Schema.Struct({
  ...StaffCreditEntryView.fields,
  customer: CustomerName,
  /** With what credit was bought. */
  paidBy: Schema.NullOr(PaidBy),
});
export type CreditMove = typeof CreditMove.Type;

export const CreditMoveFilter = Schema.Struct({
  ...narrowing,
  kind: Schema.optionalKey(CreditKind),
  before: Schema.optionalKey(CreditEntryId),
});
export type CreditMoveFilter = typeof CreditMoveFilter.Type;

/** What takes the credit of a customer next. */
export const CreditUse = Schema.TaggedUnion({
  /** An invoice that staff have written and not issued yet. */
  Draft: { id: InvoiceId },
  /** The invoice for what is renewed next, which is issued on this day. */
  Renewal: { on: CalendarDate },
  /** Staff or the customer say when, as new invoices take none by themselves. */
  ByHand: {},
});
export type CreditUse = typeof CreditUse.Type;

/** A customer who has credit. */
export const CreditHolding = Schema.Struct({
  customer: CustomerName,
  credit: Money,
  /** What gave them credit the last time. */
  source: CreditReason,
  /** What staff call it, if they gave it. The customer is not told. */
  cause: Schema.NullOr(CreditCause),
  /** The invoice that did, if it was one. */
  invoiceId: Schema.NullOr(InvoiceId),
  /** The day on which the credit last changed in any way. */
  changedOn: CalendarDate,
  /** Nothing if no invoice is to be expected. */
  next: Schema.NullOr(CreditUse),
});
export type CreditHolding = typeof CreditHolding.Type;

/** By who it is, by when their credit last changed, or by how much it is. The latest change comes first. */
export const CreditOrder = ordering({
  traits: { name: "text", changedOn: "number", credit: "number" },
  usual: { by: "changedOn", isDescending: true },
});

export const CreditHoldingFilter = Schema.Struct({
  ...narrowing,
  customerId: Schema.optionalKey(CustomerId),
  kind: Schema.optionalKey(CreditSource),
  ...CreditOrder.fields,
});
export type CreditHoldingFilter = typeof CreditHoldingFilter.Type;

export const CreditHoldings = Schema.Struct({
  ...CreditOrder.Part(CreditHolding).fields,
  /** The credit of all who match, in each currency. */
  sums: Schema.Array(Money),
});
export type CreditHoldings = typeof CreditHoldings.Type;

/** What the credit of all customers comes to, in the currency of the operator. */
export const CreditSums = Schema.Struct({
  credit: Money,
  /** How many customers have any. */
  customers: Schema.Int,
  /** What was added in this month, and what invoices took. Neither is negative. */
  added: Money,
  used: Money,
});
export type CreditSums = typeof CreditSums.Type;

/** How much credit a customer buys at once. No currency has units so small that this is little. */
export const CreditPurchase = Schema.Struct({
  amount: Amount.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000_000 })),
});
export type CreditPurchase = typeof CreditPurchase.Type;

/** The purchase of a customer, who can pay for it at once. */
export const OwnCreditPurchase = Schema.Struct({
  ...CreditPurchase.fields,
  /** A payment method that is kept, or a way to pay. Without one the invoice waits to be paid. */
  way: Schema.optionalKey(
    Schema.Union([Schema.Struct({ payMethodId: PayMethodId }), Schema.Struct({ gateway: GatewayName })]),
  ),
});
export type OwnCreditPurchase = typeof OwnCreditPurchase.Type;

/** What came of a purchase, and what is left to do for it. */
export const PurchasedCredit = Schema.Struct({
  /** The invoice of the purchase. What it sells becomes credit once it is paid. */
  invoiceId: InvoiceId,
  payment: Schema.TaggedUnion({
    /** Nothing was tried. */
    Open: {},
    /** It is paid, and the credit is there. */
    Booked: {},
    /** The payment provider tells later. */
    Pending: {},
    /** It did not go through. The invoice can be paid in another way. */
    Failed: {},
    /** The customer goes on at the provider. */
    Begun: { checkout: Checkout },
  }),
});
export type PurchasedCredit = typeof PurchasedCredit.Type;

const told = {
  amount: Positive,
  /** The customer reads it. */
  note: Line,
  /** Whether the customer gets a mail about it. */
  notify: Schema.Boolean,
};

/** What staff do about the credit of a customer. */
export const CreditChange = Schema.TaggedUnion({
  /** What is open takes of it what it can, if new invoices are paid with credit too. */
  Given: { cause: CreditCause, ...told },
  Taken: told,
  /** The customer gets an invoice that becomes credit once it is paid. The limits of what they buy themselves are not for staff. */
  Invoiced: CreditPurchase.fields,
});
export type CreditChange = typeof CreditChange.Type;
