/** How customers pay, and how money goes back to them. */
import { Schema } from "effect";

import { Amount, Positive, Price } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { CustomerId, InvoiceId, JointPaymentId, PayMethodId, TransactionId } from "./Ids.ts";
import { GatewayName } from "./Modules.ts";
import { Money } from "./Money.ts";
import { CustomerName, InvoiceName } from "./Reference.ts";
import { Line, OptionalLine } from "./Text.ts";
import { TranslatedNotes } from "./Translated.ts";
import { TransactionKind } from "./Vocabulary.ts";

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

/** Unpaid invoices that are paid at once. Each stays, and gets its part of the money. */
export const InvoiceGathering = Schema.Struct({
  invoices: Schema.Array(InvoiceId).check(Schema.isMinLength(1), Schema.isMaxLength(50), Schema.isUnique()),
});
export type InvoiceGathering = typeof InvoiceGathering.Type;

export const StaffInvoiceGathering = Schema.Struct({
  ...InvoiceGathering.fields,
  /** Whether the customer gets a mail with the address of the page where they pay. */
  announce: Schema.Boolean,
});
export type StaffInvoiceGathering = typeof StaffInvoiceGathering.Type;

/** What staff get who want several invoices to be paid at once: the address for the customer. */
export const PaymentLink = Schema.Struct({ id: JointPaymentId, url: Schema.String });
export type PaymentLink = typeof PaymentLink.Type;

/** What a movement of money is, by what it names and where the money went. */
export const kindOf = ({
  amount,
  refundOf,
  strikeOf,
}: {
  readonly amount: number;
  readonly refundOf: TransactionId | null;
  readonly strikeOf: TransactionId | null;
}): TransactionKind =>
  strikeOf !== null ? "strike" : refundOf !== null ? "refund" : amount > 0 ? "payment" : "payout";

/** Money that moved for an invoice. The amount is the part of the invoice, and negative if it went back. */
export const PaymentView = Schema.Struct({
  id: TransactionId,
  kind: TransactionKind,
  /** One of the processors, or another way in the words of the staff. */
  gateway: Schema.String,
  reference: Schema.String,
  amount: Amount,
  /** The day on which the money moved. */
  paidOn: CalendarDate,
});
export type PaymentView = typeof PaymentView.Type;

const forStaff = {
  note: Schema.String,
  /** Whether it was taken out of the books, because it never was one. */
  isStruck: Schema.Boolean,
};

/** A payment of an invoice as staff see it. */
export const StaffPaymentView = Schema.Struct({
  ...PaymentView.fields,
  ...forStaff,
  /** What the processor kept of the whole payment. */
  fee: Amount,
  /** What can still be paid back of the part. */
  refundable: Amount,
});
export type StaffPaymentView = typeof StaffPaymentView.Type;

/** A line in the list of all money that moved. */
export const TransactionEntry = Schema.Struct({
  ...PaymentView.fields,
  ...forStaff,
  amount: Money,
  fee: Money,
  /** The invoices that got a part of it. */
  invoices: Schema.Array(InvoiceName),
  customer: CustomerName,
});
export type TransactionEntry = typeof TransactionEntry.Type;

/** Money that moved, and what became of it. All amounts are in the currency of the first. */
export const TransactionView = Schema.Struct({
  ...TransactionEntry.fields,
  /** What each invoice got, or gave back if it is negative. */
  invoices: Schema.Array(Schema.Struct({ ...InvoiceName.fields, amount: Amount, refundable: Amount })),
  /** What became credit of the customer, or was taken from it. */
  credit: Amount,
  /** What can still be paid back of what no invoice got. */
  refundable: Amount,
  /** The administrator who noted it. Without one, a processor told of it. */
  admin: Schema.NullOr(Schema.String),
  createdAt: Schema.DateTimeUtc,
  /** What was paid back of it, what took it out of the books, or what it pays back itself. */
  related: Schema.Array(PaymentView),
});
export type TransactionView = typeof TransactionView.Type;

export const TransactionFilter = Schema.Struct({
  /** Part of a reference. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
  invoiceId: Schema.optionalKey(InvoiceId),
  before: Schema.optionalKey(TransactionId),
});
export type TransactionFilter = typeof TransactionFilter.Type;

/** What staff note of money that moved without a processor telling so. */
const noted = {
  paidOn: CalendarDate,
  gateway: Line,
  reference: Line,
  fee: Price,
  note: OptionalLine,
};

/** Money that has arrived for an invoice. */
export const ReceivedPayment = Schema.Struct({ ...noted, amount: Positive });
export type ReceivedPayment = typeof ReceivedPayment.Type;

/** Money that has arrived from a customer. */
export const MoneyIn = Schema.Struct({
  ...ReceivedPayment.fields,
  /** The unpaid invoices that it pays, one after the other until it is used up. */
  invoices: Schema.Array(InvoiceId).check(Schema.isUnique()),
  /** Whether what is left becomes credit of the customer. Otherwise it is only noted. */
  asCredit: Schema.Boolean,
});
export type MoneyIn = typeof MoneyIn.Type;

/** Money that staff have paid to a customer. */
export const MoneyOut = Schema.Struct({
  ...ReceivedPayment.fields,
  /** Whether it is taken from the credit of the customer. Otherwise it is only noted. */
  fromCredit: Schema.Boolean,
});
export type MoneyOut = typeof MoneyOut.Type;

/** What staff can put right about money that moved. The amount is final: what is wrong is taken out and noted again. */
export const TransactionEdit = Schema.Struct(noted);
export type TransactionEdit = typeof TransactionEdit.Type;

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
  /** Which invoice gives its part back. Without one, it is first what no invoice got, and then the newest invoice. */
  invoiceId: Schema.optionalKey(InvoiceId),
  /** Is printed on the credit note, if the refund needs one. Without it, the note says only that money went back. */
  reason: OptionalLine,
  /** Whether the customer gets a mail about it. */
  notify: Schema.Boolean,
});
export type Refund = typeof Refund.Type;
