/** Why the credit of a customer changed. */
import { Schema } from "effect";

const Invoice = { invoice: Schema.String };

export const CreditReason = Schema.TaggedUnion({
  /** It pays for an invoice. */
  Applied: Invoice,
  Overpaid: Invoice,
  FundsAdded: Invoice,
  /** What an invoice held when it was withdrawn or became cheaper. */
  InvoiceCancelled: Invoice,
  InvoiceReduced: Invoice,
  /** A payment was turned into credit instead of being paid back. */
  PaymentCredited: { payment: Schema.String },
  /** Money was paid back that had become credit. */
  RefundTaken: { refund: Schema.String },
  /** Money was paid back whose credit was spent already. */
  WrittenOff: { refund: Schema.String },
  /** Time paid for that a cheaper plan does not need. */
  Downgraded: { service: Schema.String },
  Commission: {},
  /** In the words of the staff. */
  Adjusted: { note: Schema.String },
});
export type CreditReason = typeof CreditReason.Type;
