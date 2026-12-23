/** Invoices as customers and staff see them, and as staff write them. */
import { Schema, Struct } from "effect";

import { Amount } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { CorrectionView, TimeLeft } from "./Corrections.ts";
import { Printed } from "./CustomFields.ts";
import { Format } from "./Electronic.ts";
import { Hold, HoldKind } from "./Hold.ts";
import { CorrectionId, CustomerId, DomainId, InvoiceId, InvoiceItemId, JointPaymentId, ServiceId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { GatewayName } from "./Modules.ts";
import { Money } from "./Money.ts";
import { ordering } from "./Page.ts";
import { Party } from "./Party.ts";
import { KeptMethod, PaymentView, StaffPaymentView, WaysToPay } from "./Payments.ts";
import { Purchases } from "./Purchases.ts";
import { CustomerName, InvoiceName, OrderName } from "./Reference.ts";
import { Charged } from "./Tax.ts";
import { CurrencyCode, Line, Notes, OptionalLine } from "./Text.ts";
import { InvoiceItemKind, InvoiceStatus, Standing } from "./Vocabulary.ts";

/** A line in the list of a customer's invoices. */
export const InvoiceEntry = Schema.Struct({
  ...InvoiceName.fields,
  issuedOn: CalendarDate,
  dueOn: CalendarDate,
  total: Money,
  /** What is still to be paid, with everything that corrects it. */
  balance: Money,
  /** Whether it is a proforma, which becomes an invoice with another number when it is paid. */
  isProforma: Schema.Boolean,
  /** Why it is left alone although it is unpaid. */
  hold: Schema.NullOr(HoldKind),
});
export type InvoiceEntry = typeof InvoiceEntry.Type;

const InvoiceLine = Schema.Struct({
  id: InvoiceItemId,
  description: Schema.String,
  amount: Amount,
  /** The custom fields of the service that it is for, if they are printed, as they were when it was issued. */
  fields: Schema.Array(Printed),
});

/** An attempt to pay that failed. What the provider said about it is for staff. */
const PaymentFailure = Schema.Struct({
  at: Schema.DateTimeUtc,
  gateway: Schema.String,
  /** The name of the kept payment method, or empty if none was charged. */
  method: Schema.String,
});

/** An invoice as its customer sees it, and what corrects it. All amounts are in the currency of the total. */
export const InvoiceView = Schema.Struct({
  ...InvoiceEntry.fields,
  paidOn: Schema.NullOr(CalendarDate),
  /** Who issued it and who pays it, as they were when it was issued. */
  seller: Party,
  buyer: Party,
  /** The custom fields of the customer that are printed on it, as they were when it was issued. */
  fields: Schema.Array(Printed),
  lines: Schema.Array(InvoiceLine),
  /** Less the taxes, if the prices contain them. */
  subtotal: Amount,
  taxes: Schema.Array(Charged),
  taxInclusive: Schema.Boolean,
  /** Its credit notes and debit notes, each with what its e-invoice is, if it has one. */
  corrections: Schema.Array(Schema.Struct({ ...CorrectionView.fields, einvoice: Schema.NullOr(Format) })),
  /** The invoice that took its place. */
  replacedBy: Schema.NullOr(InvoiceName),
  /** The invoices whose place it took. */
  replaces: Schema.Array(InvoiceName),
  /** Money received less what was paid back. */
  paid: Amount,
  /** What came from the customer's credit less what went there. */
  credit: Amount,
  payments: Schema.Array(PaymentView),
  notes: Schema.String,
  /** Nothing unless it is unpaid. */
  ways: Schema.NullOr(WaysToPay),
  /** The latest attempt to pay it that failed. Nothing unless it is to be paid now. */
  failure: Schema.NullOr(PaymentFailure),
  /** The latest payment of several invoices at once that it can be paid with, as long as it is unpaid. */
  together: Schema.NullOr(JointPaymentId),
  /** What its e-invoice is, if it has one. One for an account that receives the PDF alone is for staff. */
  einvoice: Schema.NullOr(Format),
});
export type InvoiceView = typeof InvoiceView.Type;

/** Several invoices that are paid at once. What was paid in another way meanwhile is not asked for again. */
export const JointPaymentView = Schema.Struct({
  id: JointPaymentId,
  invoices: Schema.Array(InvoiceEntry),
  /** What is left to pay for all of them. */
  balance: Money,
  /** Nothing is left to pay without it. */
  ways: Schema.NullOr(WaysToPay),
});
export type JointPaymentView = typeof JointPaymentView.Type;

/** A line in the list of invoices that staff see. */
export const StaffInvoiceEntry = Schema.Struct({ ...InvoiceEntry.fields, customer: CustomerName });
export type StaffInvoiceEntry = typeof StaffInvoiceEntry.Type;

/** An invoice as staff see it. */
export const StaffInvoiceView = Schema.Struct({
  ...InvoiceView.fields,
  customer: CustomerName,
  /** The language in which the customer reads it. */
  language: Language,
  /** The orders that it is the first payment of. */
  orders: Schema.Array(OrderName),
  lines: Schema.Array(
    Schema.Struct({
      ...InvoiceLine.fields,
      /** The debit note that added it. The others are on the invoice itself. */
      correctionId: Schema.NullOr(CorrectionId),
      kind: InvoiceItemKind,
      taxable: Schema.Boolean,
      standing: Standing,
      /** How much of it credit notes took back. */
      credited: Amount,
      serviceId: Schema.NullOr(ServiceId),
      domainId: Schema.NullOr(DomainId),
      /** Whether it is for a time of a service or domain. Who takes it back decides what becomes of that time. */
      coversTime: Schema.Boolean,
    }),
  ),
  payments: Schema.Array(StaffPaymentView),
  hold: Schema.NullOr(Hold),
  /** How it is to be paid, which decides who is charged. */
  gateway: Schema.NullOr(GatewayName),
});
export type StaffInvoiceView = typeof StaffInvoiceView.Type;

/** Customers do not see drafts. */
export const IssuedStatus = InvoiceStatus.pick(["unpaid", "paid", "cancelled", "refunded"]);

export const InvoiceFilter = Schema.Struct({
  status: Schema.optionalKey(IssuedStatus),
  before: Schema.optionalKey(InvoiceId),
});
export type InvoiceFilter = typeof InvoiceFilter.Type;

/** For how many days ahead an unpaid invoice counts as one that is due soon. */
export const comingDays = 14;

/** What is asked about invoices every day: which are late, which come next, and what was paid. */
export const InvoiceFigure = Schema.Literals(["overdue", "upcoming", "paid_this_month"]);
export type InvoiceFigure = typeof InvoiceFigure.Type;

/** By what the staff's list can be put in order. A number follows the one before it, as invoices do. */
export const InvoiceOrder = ordering({
  traits: { number: "age", issuedOn: "number", dueOn: "number", total: "number", balance: "number" },
  usual: { by: "number", isDescending: true },
});

const narrowing = {
  /** Issued on this day or later. */
  issuedFrom: Schema.optionalKey(CalendarDate),
  /** Issued on this day or earlier. */
  issuedUntil: Schema.optionalKey(CalendarDate),
  /** Due on an earlier day. */
  dueBefore: Schema.optionalKey(CalendarDate),
  /** How it is to be paid, or how some of it was. */
  gateway: Schema.optionalKey(GatewayName),
  hold: Schema.optionalKey(HoldKind),
  /** Part of a number, what a customer is called, or an amount. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
};

export const StaffInvoiceFilter = Schema.Struct({
  /** A status, or one of the figures, which are narrower. */
  status: Schema.optionalKey(Schema.Literals([...InvoiceStatus.literals, ...InvoiceFigure.literals])),
  currency: Schema.optionalKey(CurrencyCode),
  ...narrowing,
  ...InvoiceOrder.fields,
});
export type StaffInvoiceFilter = typeof StaffInvoiceFilter.Type;

/** The invoices that the figures count. Each figure has its own status and currency. */
export const InvoiceFiguresFilter = Schema.Struct(narrowing);
export type InvoiceFiguresFilter = typeof InvoiceFiguresFilter.Type;

/** How many invoices of one currency a figure counts, and what is owed for them or was paid. */
export const InvoiceTally = Schema.Struct({ figure: InvoiceFigure, count: Schema.Int, sum: Money });
export type InvoiceTally = typeof InvoiceTally.Type;

const WrittenLine = Schema.Struct({ description: Line, amount: Amount, taxable: Schema.Boolean });

const linesOf = <S extends Schema.Constraint>(line: S) =>
  Schema.Array(line).check(Schema.isMinLength(1), Schema.isMaxLength(200));

/** For how many days staff let a customer wait with the payment if they say nothing else. */
export const usualDays = 14;

/** An invoice that staff write. It is a draft until it is issued. */
export const InvoiceInput = Schema.Struct({
  due: CalendarDate,
  /** Are printed on the invoice. */
  notes: Notes,
  lines: linesOf(WrittenLine),
});
export type InvoiceInput = typeof InvoiceInput.Type;

/** An invoice without a number as it shall be. */
export const InvoiceEdit = Schema.Struct({
  ...InvoiceInput.fields,
  /** One with an ID is a line that the invoice has. Lines that are left out are taken off. */
  lines: linesOf(Schema.Struct({ ...WrittenLine.fields, id: Schema.optionalKey(InvoiceItemId) })),
});
export type InvoiceEdit = typeof InvoiceEdit.Type;

/** An invoice as it should have been, and why it was not. */
export const InvoiceReplacement = Schema.Struct({
  ...InvoiceEdit.fields,
  /** Is printed on the credit note that takes the old one back. */
  reason: OptionalLine,
});
export type InvoiceReplacement = typeof InvoiceReplacement.Type;

/** Several unpaid invoices that become one. */
export const InvoiceMerger = Schema.Struct({
  invoices: Schema.Array(InvoiceId).check(Schema.isMinLength(2), Schema.isMaxLength(50), Schema.isUnique()),
});
export type InvoiceMerger = typeof InvoiceMerger.Type;

/** What is to be paid of an invoice, whether that happens by itself, and what happens if it does not. */
export const OwedInvoice = Schema.Struct({
  ...Struct.pick(InvoiceEntry.fields, ["id", "number", "dueOn", "balance", "hold"]),
  about: Purchases,
  /** What is charged for it by itself, and when. Nothing if the customer pays it by hand. */
  charge: Schema.NullOr(Schema.Struct({ day: CalendarDate, method: KeptMethod })),
  /** The day on which the first service on it is suspended if nobody pays until then. */
  suspendsOn: Schema.NullOr(CalendarDate),
});
export type OwedInvoice = typeof OwedInvoice.Type;

/** What the account owes. */
export const Owed = Schema.Struct({
  /** What can be paid now. Left out is what a payment is under way for. */
  balance: Money,
  /** The unpaid invoices, those that are due first before the others. */
  invoices: Schema.Array(OwedInvoice),
});
export type Owed = typeof Owed.Type;

/** The lines of a draft that move to another one. */
export const InvoiceSplit = Schema.Struct({
  lines: Schema.Array(InvoiceItemId).check(Schema.isMinLength(1), Schema.isUnique()),
});
export type InvoiceSplit = typeof InvoiceSplit.Type;

/** How an invoice is withdrawn. */
export const Withdrawal = Schema.Struct({
  time: TimeLeft,
  /** Is printed on the credit note. Without one, the note says only that the invoice is cancelled. */
  reason: OptionalLine,
});
export type Withdrawal = typeof Withdrawal.Type;

/** What is due now, invoiced at once. */
export const DueInvoicing = Schema.Struct({
  /** Whether the customer is mailed the invoices, as the daily work would. */
  notify: Schema.Boolean,
});
export type DueInvoicing = typeof DueInvoicing.Type;

/** A later day until which an invoice can be paid. */
export const Deferral = Schema.Struct({ due: CalendarDate });
export type Deferral = typeof Deferral.Type;

/** How an invoice is to be paid, which decides who is charged. Without a way, as the customer likes. */
export const WayChoice = Schema.Struct({ gateway: Schema.NullOr(GatewayName) });
export type WayChoice = typeof WayChoice.Type;
