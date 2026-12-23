/** The credit of a customer: how it changes, and why. */
import { Schema } from "effect";

import { Amount, NotZero } from "./Amount.ts";
import { CreditEntryId, InvoiceId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { Page } from "./Page.ts";
import { Line } from "./Text.ts";

const Invoice = { invoice: Schema.String };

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
  /** It was there in another system before. */
  Imported: {},
  /** In the words of the staff. */
  Adjusted: { note: Schema.String },
});
export type CreditReason = typeof CreditReason.Type;

/** A change of the credit as the customer sees it. */
export const CreditEntryView = Schema.Struct({
  id: CreditEntryId,
  /** Negative if credit was used or taken. */
  amount: Money,
  reason: CreditReason,
  /** The invoice that gave or took it. */
  invoiceId: Schema.NullOr(InvoiceId),
  createdAt: Schema.DateTimeUtc,
});
export type CreditEntryView = typeof CreditEntryView.Type;

/** How much credit the customer can buy now, in the currency of their account. */
export const CreditOffer = Schema.Struct({
  minimum: Schema.NullOr(Amount),
  /** What the operator allows at once, or less if the balance would become too high. */
  maximum: Schema.NullOr(Amount),
  /** Only who has an active order can buy any, and the customer has none. */
  lacksOrder: Schema.Boolean,
});
export type CreditOffer = typeof CreditOffer.Type;

/** The credit that there is now, how it came about, and how much can be added. */
export const CreditView = Schema.Struct({ balance: Money, offer: CreditOffer, ...Page(CreditEntryView).fields });
export type CreditView = typeof CreditView.Type;

/** A change of the credit as staff see it. */
export const StaffCreditEntryView = Schema.Struct({
  ...CreditEntryView.fields,
  /** The administrator who changed it. */
  admin: Schema.NullOr(Schema.String),
});
export type StaffCreditEntryView = typeof StaffCreditEntryView.Type;

export const CreditFilter = Schema.Struct({ before: Schema.optionalKey(CreditEntryId) });
export type CreditFilter = typeof CreditFilter.Type;

/** What staff give to the customer, or take if it is negative, for a reason that the customer reads. */
export const CreditChange = Schema.Struct({
  amount: NotZero,
  note: Line,
});
export type CreditChange = typeof CreditChange.Type;

/** How much credit a customer buys at once. No currency has units so small that this is little. */
export const CreditPurchase = Schema.Struct({
  amount: Amount.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000_000_000 })),
});
export type CreditPurchase = typeof CreditPurchase.Type;
