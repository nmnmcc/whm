/** Invoices as customers and staff see them, and as staff write them. */
import { Schema } from "effect";

import { Amount } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { CustomerId, DomainId, InvoiceId, InvoiceItemId, ServiceId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { Party } from "./Party.ts";
import { PaymentView, StaffPaymentView, WaysToPay } from "./Payments.ts";
import { CustomerName, InvoiceName, OrderName } from "./Reference.ts";
import { Charged } from "./Tax.ts";
import { Line, Notes, OptionalLine } from "./Text.ts";
import { InvoiceItemKind, InvoiceStatus } from "./Vocabulary.ts";

/** A line in the list of a customer's invoices. */
export const InvoiceEntry = Schema.Struct({
  ...InvoiceName.fields,
  issuedOn: CalendarDate,
  dueOn: CalendarDate,
  total: Money,
  /** What is still to be paid. */
  balance: Money,
});
export type InvoiceEntry = typeof InvoiceEntry.Type;

const InvoiceLine = Schema.Struct({ id: InvoiceItemId, description: Schema.String, amount: Amount });

/** An invoice as its customer sees it. All amounts are in the currency of the total. */
export const InvoiceView = Schema.Struct({
  ...InvoiceEntry.fields,
  paidAt: Schema.NullOr(Schema.DateTimeUtc),
  /** Who issued it and who pays it, as they were when it was issued. */
  seller: Party,
  buyer: Party,
  lines: Schema.Array(InvoiceLine),
  /** Less the taxes, if the prices contain them. */
  subtotal: Amount,
  taxes: Schema.Array(Charged),
  taxInclusive: Schema.Boolean,
  /** Money received less what was paid back. */
  paid: Amount,
  /** What came from the customer's credit less what went there. */
  credit: Amount,
  payments: Schema.Array(PaymentView),
  notes: Schema.String,
  /** Nothing unless it is unpaid. */
  ways: Schema.NullOr(WaysToPay),
});
export type InvoiceView = typeof InvoiceView.Type;

/** A line in the list of invoices that staff see. */
export const StaffInvoiceEntry = Schema.Struct({ ...InvoiceEntry.fields, customer: CustomerName });
export type StaffInvoiceEntry = typeof StaffInvoiceEntry.Type;

/** An invoice as staff see it. */
export const StaffInvoiceView = Schema.Struct({
  ...InvoiceView.fields,
  customer: CustomerName,
  order: Schema.NullOr(OrderName),
  lines: Schema.Array(
    Schema.Struct({
      ...InvoiceLine.fields,
      kind: InvoiceItemKind,
      taxable: Schema.Boolean,
      serviceId: Schema.NullOr(ServiceId),
      domainId: Schema.NullOr(DomainId),
    }),
  ),
  payments: Schema.Array(StaffPaymentView),
  /** Whether it is for a time of a service or domain. Who cancels it decides what becomes of that time. */
  coversTime: Schema.Boolean,
  /** Whether it was cancelled and the customer has that time without paying for it. */
  waived: Schema.Boolean,
});
export type StaffInvoiceView = typeof StaffInvoiceView.Type;

/** Customers do not see drafts. */
export const IssuedStatus = InvoiceStatus.pick(["unpaid", "paid", "cancelled", "refunded"]);

export const InvoiceFilter = Schema.Struct({
  status: Schema.optionalKey(IssuedStatus),
  before: Schema.optionalKey(InvoiceId),
});
export type InvoiceFilter = typeof InvoiceFilter.Type;

export const StaffInvoiceFilter = Schema.Struct({
  status: Schema.optionalKey(InvoiceStatus),
  /** Due on an earlier day. Unpaid invoices that were due before today are overdue. */
  dueBefore: Schema.optionalKey(CalendarDate),
  /** Part of a number or of the name of a customer. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
  before: Schema.optionalKey(InvoiceId),
});
export type StaffInvoiceFilter = typeof StaffInvoiceFilter.Type;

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

/** An invoice as it shall be. */
export const InvoiceEdit = Schema.Struct({
  ...InvoiceInput.fields,
  /** One with an ID is a line that the invoice has. Lines that are left out are taken off. */
  lines: linesOf(Schema.Struct({ ...WrittenLine.fields, id: Schema.optionalKey(InvoiceItemId) })),
});
export type InvoiceEdit = typeof InvoiceEdit.Type;

/** How an invoice is withdrawn. */
export const Withdrawal = Schema.Struct({
  /**
   * What becomes of the time that it is for: the customer has it without
   * paying, or it is invoiced again, though not before a service or domain is
   * set up. Nothing if the invoice is for no time.
   */
  time: Schema.NullOr(Schema.Literals(["waived", "rebilled"])),
});
export type Withdrawal = typeof Withdrawal.Type;
