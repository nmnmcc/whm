/** The books of the operator as files for accountants: a journal for any program, and a batch for DATEV. */
import { Schema } from "effect";

import { Amount } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { Money } from "./Money.ts";
import { Span } from "./Spans.ts";

/** The columns of the journal, one posting in each row. */
export const journalColumns = [
  "day",
  "document",
  "description",
  "debitAccount",
  "creditAccount",
  "amount",
  "currency",
] as const;
export type JournalColumn = (typeof journalColumns)[number];

/** What can be booked: documents, money that moved, credit that was given, and credit that paid an invoice. */
export const Booking = Schema.Literals([
  "Invoiced",
  "Debited",
  "Credited",
  "Paid",
  "PaidBack",
  "Struck",
  "Granted",
  "Moved",
]);

/** Something that is booked and cannot be in the file for DATEV, so that somebody has to book it by hand. */
export const Omission = Schema.Struct({
  day: CalendarDate,
  kind: Booking,
  /** The number of the document, or the reference of the payment. Empty if it has none. */
  document: Schema.String,
  /** Negative for what goes back to the customer. */
  amount: Money,
  /** It is not in euros, or it charges two taxes, which one account cannot take out. */
  reason: Schema.Literals(["currency", "two_taxes"]),
});
export type Omission = typeof Omission.Type;

/** So many omissions are named. The others are only counted. */
export const mostOmissions = 200;

/** What the file for DATEV has of some days, and what it lacks. */
export const Batch = Schema.Struct({
  /** How many invoices, credit notes and debit notes are in it. */
  documents: Schema.Int,
  /** What these come to together, in euros. */
  total: Amount,
  /** What it lacks, the oldest first, and not more than 200. */
  omitted: Schema.Array(Omission),
  /** How many it lacks in all. */
  omissions: Schema.Int,
});
export type Batch = typeof Batch.Type;

/**
 * Whether the files can be made for some days. DATEV takes one fiscal year in a
 * file, and only what is booked in euros.
 */
export const BooksView = Schema.Struct({
  span: Span,
  isSetUp: Schema.Boolean,
  datev: Schema.Literals(["ready", "not_set_up", "two_years"]),
  /** Nothing unless the file for DATEV can be made. */
  batch: Schema.NullOr(Batch),
});
export type BooksView = typeof BooksView.Type;
