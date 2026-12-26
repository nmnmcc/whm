/**
 * The statement of an account: what a customer owed when a span began, every
 * change in it, and what they owe when it ends. It is written from the books,
 * so that it says what they say.
 */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { CreditReason } from "./Credit.ts";
import { Recurring } from "./Cycle.ts";
import { InvoiceId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { Taken } from "./Payments.ts";
import { Span } from "./Spans.ts";

const Invoice = { invoiceId: InvoiceId, invoice: Schema.String };
const Note = { ...Invoice, note: Schema.String };
const Shares = {
  invoices: Schema.Array(Schema.Struct(Invoice)),
  /** What the processor took or gave back in another currency, if it did. */
  taken: Schema.optionalKey(Taken),
};

/** What changed what a customer owes. */
export const Change = Schema.TaggedUnion({
  /** An invoice was issued. What it sells of credit is paid in advance, and is not owed. */
  Invoiced: Invoice,
  /** A debit note added to an invoice. */
  Debited: Note,
  /** A credit note took back some or all of an invoice. */
  Credited: Note,
  /** Money came from the customer, for these invoices, or else as credit. */
  Paid: Shares,
  /** Money went back to the customer, from these invoices, or else from their credit. */
  PaidBack: Shares,
  /** Money that was booked never arrived, or went back by itself, and is taken out. */
  Struck: Shares,
  /** Credit that was given or taken for no invoice. */
  Granted: { reason: CreditReason },
});
export type Change = typeof Change.Type;

/** The invoice that money was for, if it was for one alone. */
const one = ({ invoices }: { readonly invoices: ReadonlyArray<{ readonly invoiceId: InvoiceId }> }) =>
  invoices.length === 1 ? (invoices[0]?.invoiceId ?? null) : null;

/** The invoice that a change is about, if it is about one. */
export const invoiceOf = (change: Change): InvoiceId | null =>
  Change.match(change, {
    Invoiced: ({ invoiceId }) => invoiceId,
    Debited: ({ invoiceId }) => invoiceId,
    Credited: ({ invoiceId }) => invoiceId,
    Paid: one,
    PaidBack: one,
    Struck: one,
    Granted: () => null,
  });

export const StatementLine = Schema.Struct({
  day: CalendarDate,
  change: Change,
  /** More is owed by a positive amount, less by a negative one. */
  amount: Money,
  /** What is owed after it. What is negative, the customer has in credit. */
  balance: Money,
});
export type StatementLine = typeof StatementLine.Type;

export const Statement = Schema.Struct({
  span: Span,
  opening: Money,
  lines: Schema.Array(StatementLine),
  closing: Money,
});
export type Statement = typeof Statement.Type;

/** How often a statement is sent by itself, each for the months that are over by then. */
export const StatementRhythm = Recurring.pick(["monthly", "quarterly"]);
export type StatementRhythm = typeof StatementRhythm.Type;

/** Whether the customer gets statements by themselves. */
export const StatementSending = Schema.Struct({
  /** Nothing if none are sent. */
  every: Schema.NullOr(StatementRhythm),
});
export type StatementSending = typeof StatementSending.Type;

export const OwnStatementSending = Schema.Struct({
  ...StatementSending.fields,
  /** The day of the next one, if any are sent. */
  nextOn: Schema.NullOr(CalendarDate),
});
export type OwnStatementSending = typeof OwnStatementSending.Type;
