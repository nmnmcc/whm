/** Invoices as customers and staff see them, and as staff write them. */
import { Schema } from "effect";

import { Amount } from "./Amount.ts";
import { CalendarDate, Year } from "./CalendarDate.ts";
import { CorrectionView, TimeLeft } from "./Corrections.ts";
import { Printed } from "./CustomFields.ts";
import { Period } from "./Cycle.ts";
import { Format } from "./Electronic.ts";
import { Hold, HoldKind } from "./Hold.ts";
import {
  ActivityId,
  CorrectionId,
  CustomerId,
  DomainId,
  InvoiceId,
  InvoiceItemId,
  JointPaymentId,
  ServiceId,
  TicketId,
} from "./Ids.ts";
import { Language } from "./Language.ts";
import { GatewayName } from "./Modules.ts";
import { Money } from "./Money.ts";
import { Objecting } from "./Objections.ts";
import { ordering } from "./Page.ts";
import { Party } from "./Party.ts";
import { OpenLink } from "./PaymentLinks.ts";
import { FailureCause, KeptMethod, PaidBy, PaymentView, StaffPaymentView, WaysToPay } from "./Payments.ts";
import { Purchases } from "./Purchases.ts";
import { Pursuit } from "./Pursuit.ts";
import { CustomerName, InvoiceName, OrderName } from "./Reference.ts";
import { Renewing } from "./Renewals.ts";
import { TicketNumber } from "./Support.ts";
import { Charged, Shares } from "./Tax.ts";
import { CurrencyCode, HostName, Line, Notes, OptionalLine } from "./Text.ts";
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

/** A charge that comes by itself, and what is charged. */
export const Charge = Schema.Struct({
  day: CalendarDate,
  method: KeptMethod,
  /** The one that is charged as soon as that one is not kept any more. */
  next: Schema.NullOr(KeptMethod),
});

/** The first and the last of some days on which something can be charged. */
export const ChargeSpan = Schema.Struct({ from: CalendarDate, until: CalendarDate });

/** A line in the list of a customer's own invoices: what it is for, how it was or will be paid, and what comes if it is not. */
export const OwnInvoiceEntry = Schema.Struct({
  ...InvoiceEntry.fields,
  about: Purchases,
  /** What money came for it so far, each way once. */
  paidBy: Schema.Array(PaidBy),
  /** Whether some of it was paid with the credit of the account. */
  usesCredit: Schema.Boolean,
  /** What is charged for it by itself, and when. Nothing if the customer pays it by hand. */
  charge: Schema.NullOr(Charge),
  /** The day on which the first service on it is suspended if nobody pays until then. */
  suspendsOn: Schema.NullOr(CalendarDate),
});
export type OwnInvoiceEntry = typeof OwnInvoiceEntry.Type;

/** Some days of a cycle that an amount pays for, or that are paid back with it. */
export const LinePart = Schema.Struct({
  /** What the days are for, in the language of the invoice. */
  name: Schema.String,
  /** What the whole cycle costs. */
  price: Amount,
  days: Schema.Int,
  /** How many days the cycle has. What is paid once is for one day of one. */
  of: Schema.Int,
  /** What the days cost. It is negative if they are paid back. */
  amount: Amount,
});
export type LinePart = typeof LinePart.Type;

export const InvoiceLine = Schema.Struct({
  id: InvoiceItemId,
  description: Schema.String,
  amount: Amount,
  taxable: Schema.Boolean,
  /** The time that it pays for. */
  period: Schema.NullOr(Period),
  /** How the amount comes about if that is not the price of one cycle. They add up to it. */
  parts: Schema.Array(LinePart),
  /** The custom fields of the service that it is for, if they are printed, as they were when it was issued. */
  fields: Schema.Array(Printed),
});
export type InvoiceLine = typeof InvoiceLine.Type;

/** An attempt to pay that failed. What the provider said about it is for staff. */
const FailedPayment = Schema.Struct({
  id: ActivityId,
  at: Schema.DateTimeUtc,
  gateway: Schema.String,
  /** The name of the kept payment method, or empty if none was charged. */
  method: Schema.String,
  /** What was charged, as far as it is known. */
  amount: Schema.NullOr(Money),
  /** Why, if anybody tells. */
  cause: Schema.NullOr(FailureCause),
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
  /** The number of the customer's own order, if they have named one. */
  purchaseOrder: Schema.String,
  /** Nothing unless it is unpaid, and no payment for it is under way. */
  ways: Schema.NullOr(WaysToPay),
  /** The latest payment of several invoices at once that it can be paid with, as long as it is unpaid. */
  together: Schema.NullOr(JointPaymentId),
  /** What its e-invoice is, if it has one. One for an account that receives the PDF alone is for staff. */
  einvoice: Schema.NullOr(Format),
});
export type InvoiceView = typeof InvoiceView.Type;

/** The same for its customer, with what it is for, what was tried to pay it, and what comes next. */
export const OwnInvoiceView = Schema.Struct({
  ...InvoiceView.fields,
  ...OwnInvoiceEntry.fields,
  /** The orders that it is the first payment of. */
  orders: Schema.Array(OrderName),
  /** The payment that is under way, if one is. */
  awaited: Schema.NullOr(
    Schema.Struct({
      /** How it is made and what its processor calls it, as far as anybody told. */
      gateway: Schema.NullOr(Schema.String),
      reference: Schema.NullOr(Schema.String),
      /** The last day on which it is waited for. Then everything goes on. */
      until: CalendarDate,
    }),
  ),
  /** The days to which its customer can move the next charge, from the one on which it would be by itself. */
  movable: Schema.NullOr(ChargeSpan),
  /** Whether the customer has said that it is wrong, or could. Null if the operator takes that as any other ticket. */
  objecting: Schema.NullOr(Objecting),
  /**
   * What an authority said last of the tax ID of the buyer, if the invoice has no taxes because of it. Nothing if none was
   * asked.
   */
  taxIdCheck: Schema.NullOr(
    Schema.Struct({
      number: Schema.String,
      isValid: Schema.Boolean,
      name: Schema.String,
      checkedAt: Schema.DateTimeUtc,
    }),
  ),
  /** The links with which somebody else can pay it still. */
  links: Schema.Array(OpenLink),
  /** The attempts to pay it that failed, the latest first. */
  failures: Schema.Array(FailedPayment),
  /** What it costs and ends after today if nobody pays it, day by day. The mails about it are not named. */
  steps: Schema.Array(Pursuit),
});
export type OwnInvoiceView = typeof OwnInvoiceView.Type;

/** Several invoices that are paid at once. What was paid in another way meanwhile is not asked for again. */
export const JointPaymentView = Schema.Struct({
  id: JointPaymentId,
  invoices: Schema.Array(InvoiceEntry),
  /** What is left to pay for all of them. */
  balance: Money,
  /** What of that is net and what is tax. Null if some of it was paid already, or an invoice was corrected. */
  shares: Schema.NullOr(Shares),
  /** Nothing is left to pay without it. */
  ways: Schema.NullOr(WaysToPay),
});
export type JointPaymentView = typeof JointPaymentView.Type;

/** How an unpaid invoice is to be paid: with what its customer has left for that, or in a way that they chose. */
export const InvoiceWay = Schema.Struct({
  gateway: GatewayName,
  method: Schema.NullOr(
    Schema.Struct({
      label: Schema.String,
      /** Whether its last month has passed, so that it cannot be charged. */
      isEnded: Schema.Boolean,
    }),
  ),
});
export type InvoiceWay = typeof InvoiceWay.Type;

/** A line in the list of invoices that staff see. */
export const StaffInvoiceEntry = Schema.Struct({
  ...InvoiceEntry.fields,
  customer: CustomerName,
  /** Nothing unless it is unpaid, and if its customer pays as they like. */
  way: Schema.NullOr(InvoiceWay),
  /** What is done about it next if nobody pays it. */
  next: Schema.NullOr(Pursuit),
});
export type StaffInvoiceEntry = typeof StaffInvoiceEntry.Type;

/** An invoice as staff see it. */
export const StaffInvoiceView = Schema.Struct({
  ...InvoiceView.fields,
  customer: CustomerName,
  /** The language in which the customer reads it. */
  language: Language,
  /** The orders that it is the first payment of. */
  orders: Schema.Array(OrderName),
  /** The ticket in which the customer says that it is wrong. */
  objection: Schema.NullOr(Schema.Struct({ id: TicketId, number: TicketNumber })),
  lines: Schema.Array(
    Schema.Struct({
      ...InvoiceLine.fields,
      /** The debit note that added it. The others are on the invoice itself. */
      correctionId: Schema.NullOr(CorrectionId),
      kind: InvoiceItemKind,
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

/** Which of the invoices of the account are meant. */
export const OwnInvoiceSelection = Schema.Struct({
  status: Schema.optionalKey(IssuedStatus),
  /** A part of a number or of what is on an invoice, or an amount. */
  search: Schema.optionalKey(OptionalLine),
  /** The name of a website or domain that they are for. */
  site: Schema.optionalKey(HostName),
  /** The year in which they were issued. */
  year: Schema.optionalKey(Year),
});
export type OwnInvoiceSelection = typeof OwnInvoiceSelection.Type;

export const OwnInvoiceFilter = Schema.Struct({
  ...OwnInvoiceSelection.fields,
  before: Schema.optionalKey(InvoiceId),
});
export type OwnInvoiceFilter = typeof OwnInvoiceFilter.Type;

/** By what the invoices of an account can be narrowed down, and what stands above them. */
export const OwnInvoiceSummary = Schema.Struct({
  /** The credit that there is now. */
  credit: Money,
  /** What is charged by itself for whatever has no way to pay of its own, or nothing if all is paid by hand. */
  method: Schema.NullOr(KeptMethod),
  /** The money that came this year, less what went back. */
  paidThisYear: Money,
  /** The years in which invoices were issued, the latest first. */
  years: Schema.Array(Year),
  /** The websites and domains that invoices are for. */
  sites: Schema.Array(HostName),
});
export type OwnInvoiceSummary = typeof OwnInvoiceSummary.Type;

/** The columns of the list as a file. */
export const OwnInvoiceColumn = Schema.Literals([
  "number",
  "issuedOn",
  "dueOn",
  "contents",
  "gateway",
  "status",
  "amount",
  "outstanding",
]);
export type OwnInvoiceColumn = typeof OwnInvoiceColumn.Type;

/** What comes next by itself: an invoice is issued, it is charged, or it is due to be paid by hand. */
export const ScheduledStep = Schema.Literals(["invoice", "charge", "due"]);
export type ScheduledStep = typeof ScheduledStep.Type;

export const Scheduled = Schema.Struct({
  day: CalendarDate,
  step: ScheduledStep,
  /** The invoice that waits for its payment, or what will be on one. */
  about: Schema.Union([
    Schema.TaggedStruct("Invoice", InvoiceName.fields),
    Schema.TaggedStruct("Renewal", { what: Renewing }),
  ]),
  /** What is charged. */
  method: Schema.NullOr(KeptMethod),
  /** What is charged as soon as that is not kept any more. */
  next: Schema.NullOr(KeptMethod),
  amount: Money,
});
export type Scheduled = typeof Scheduled.Type;

/** The parts of the list that staff go through every day. An unpaid invoice may be late, left alone, or both. */
export const InvoiceShelf = Schema.Literals(["unpaid", "overdue", "held", "draft"]);
export type InvoiceShelf = typeof InvoiceShelf.Type;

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
  /** Late for at least so many days. With 0 it is due today or was before. */
  lateBy: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3650 }))),
  /** How it is to be paid, or how some of it was. */
  gateway: Schema.optionalKey(GatewayName),
  currency: Schema.optionalKey(CurrencyCode),
  /** Part of a number, what a customer is called, or an amount. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
  /** With a line for this service. */
  serviceId: Schema.optionalKey(ServiceId),
  /** A status, or a part of the unpaid ones: those that are late, and those that are left alone. */
  status: Schema.optionalKey(Schema.Literals([...InvoiceStatus.literals, "overdue", "held"])),
};

export const StaffInvoiceFilter = Schema.Struct({
  ...narrowing,
  ...InvoiceOrder.fields,
});
export type StaffInvoiceFilter = typeof StaffInvoiceFilter.Type;

/** Which invoices are added up. */
export const InvoiceSumsFilter = Schema.Struct(narrowing);
export type InvoiceSumsFilter = typeof InvoiceSumsFilter.Type;

/** What the list comes to. */
export const InvoiceSums = Schema.Struct({
  /** How many match in each part of the list, whichever of them is asked for. */
  counts: Schema.Struct({
    all: Schema.Int,
    unpaid: Schema.Int,
    overdue: Schema.Int,
    held: Schema.Int,
    draft: Schema.Int,
  }),
  /** What is still to be paid for those that match, in each currency by itself. */
  owed: Schema.Array(Money),
  /** What all of that is worth in the currency of the operator. */
  worth: Money,
});
export type InvoiceSums = typeof InvoiceSums.Type;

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

/** What the account owes. */
export const Owed = Schema.Struct({
  /** What can be paid now. Left out is what a payment is under way for. */
  balance: Money,
  /** The unpaid invoices, those that are due first before the others. */
  invoices: Schema.Array(OwnInvoiceEntry),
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
