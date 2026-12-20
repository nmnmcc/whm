/** How customers pay, and how money goes back to them. */
import { Schema } from "effect";

import { Amount, Positive, Price } from "./Amount.ts";
import { CustomerId, InvoiceId, PayMethodId, TransactionId } from "./Ids.ts";
import { GatewayName } from "./Modules.ts";
import { Money } from "./Money.ts";
import { CustomerName, InvoiceName } from "./Reference.ts";
import { Line, OptionalLine } from "./Text.ts";
import { TranslatedNotes } from "./Translated.ts";

/** A payment method that the processor keeps for the customer. */
export const PayMethodView = Schema.Struct({
  id: PayMethodId,
  gateway: GatewayName,
  /** What the customer knows it by, such as `Visa •••• 4242`. */
  label: Schema.String,
  /** The month until which it is valid, written `YYYY-MM`, or nothing if it has no end. */
  expires: Schema.String,
  /** Whether it is the one that is charged by itself. */
  isDefault: Schema.Boolean,
});
export type PayMethodView = typeof PayMethodView.Type;

/** How an unpaid invoice can be paid. */
export const WaysToPay = Schema.Struct({
  /** The processors in use, beginning with the one that the customer has chosen. */
  gateways: Schema.Array(GatewayName),
  /** The payment methods that can be charged, beginning with the usual one. */
  payMethods: Schema.Array(PayMethodView),
  /** How much the credit of the customer can pay. */
  credit: Amount,
});
export type WaysToPay = typeof WaysToPay.Type;

/** What the customer does to pay. */
export const Checkout = Schema.TaggedUnion({
  /** The customer goes to a page of the processor. */
  Redirect: { url: Schema.URLFromString },
  /** The customer sends the amount by themselves, and names the invoice by its number. */
  Instructions: { text: TranslatedNotes, number: Schema.String, amount: Money },
});
export type Checkout = typeof Checkout.Type;

/** What became of a payment or a refund that was asked for. If it is not booked yet, the processor will tell later. */
export const Outcome = Schema.Struct({ isBooked: Schema.Boolean });

/** What the page of an invoice tells someone who comes back from a processor without having paid. */
export const Unpaid = Schema.Literals(["pending", "failed"]);
export type Unpaid = typeof Unpaid.Type;

/** A payment, or a refund if the amount is negative. */
export const PaymentView = Schema.Struct({
  id: TransactionId,
  /** One of the processors, or another way in the words of the staff. */
  gateway: Schema.String,
  reference: Schema.String,
  amount: Amount,
  createdAt: Schema.DateTimeUtc,
});
export type PaymentView = typeof PaymentView.Type;

const forStaff = { note: Schema.String, refundOf: Schema.NullOr(TransactionId) };

/** A payment of an invoice as staff see it. */
export const StaffPaymentView = Schema.Struct({
  ...PaymentView.fields,
  ...forStaff,
  /** What the processor kept. */
  fee: Amount,
  /** What can still be paid back of it. */
  refundable: Amount,
});
export type StaffPaymentView = typeof StaffPaymentView.Type;

/** A line in the list of all payments and refunds. */
export const TransactionEntry = Schema.Struct({
  ...PaymentView.fields,
  ...forStaff,
  amount: Money,
  fee: Money,
  invoice: InvoiceName,
  customer: CustomerName,
});
export type TransactionEntry = typeof TransactionEntry.Type;

export const TransactionFilter = Schema.Struct({
  /** Part of a reference. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
  invoiceId: Schema.optionalKey(InvoiceId),
  before: Schema.optionalKey(TransactionId),
});
export type TransactionFilter = typeof TransactionFilter.Type;

/** Money that has arrived without a processor telling so. */
export const ReceivedPayment = Schema.Struct({
  gateway: Line,
  reference: Line,
  amount: Positive,
  fee: Price,
  note: OptionalLine,
});
export type ReceivedPayment = typeof ReceivedPayment.Type;

/** How money goes back to a customer. */
export const Way = Schema.TaggedUnion({
  /** It becomes credit. */
  Credit: {},
  /** The processor of the payment pays it back. */
  Gateway: {},
  /** Staff have paid it back by themselves, under this reference. */
  External: { reference: Line },
});
export type Way = typeof Way.Type;

export const Refund = Schema.Struct({
  amount: Positive,
  way: Way,
  /** Is printed on the credit note, if the refund needs one. Without it, the note says only that money went back. */
  reason: OptionalLine,
  /** Whether the customer gets a mail about it. */
  notify: Schema.Boolean,
});
export type Refund = typeof Refund.Type;
