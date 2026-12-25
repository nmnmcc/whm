/** The books of the operator as files for accountants: a journal for any program, and a batch for DATEV. */
import { Array, Schema } from "effect";

import { Amount } from "./Amount.ts";
import { CalendarDate, Month, monthOf, Year } from "./CalendarDate.ts";
import { BookedId, BooksHandoverId, CustomerId } from "./Ids.ts";
import { Related } from "./Matter.ts";
import { Money } from "./Money.ts";
import { Rate } from "./Rate.ts";
import { AccountNumber } from "./Settings.ts";
import { Span, SpanFilter } from "./Spans.ts";
import { CountryCode } from "./Text.ts";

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

/** Which entries of some days are meant: those that were not handed over yet, or those of one handover. Otherwise all. */
export const BooksPart = Schema.Union([Schema.Literal("open"), BooksHandoverId]);
export type BooksPart = typeof BooksPart.Type;

/** The days that a file of the books is about, and which entries of them it has. */
export const BooksFilter = Schema.Struct({ ...SpanFilter.fields, part: Schema.optionalKey(BooksPart) });
export type BooksFilter = typeof BooksFilter.Type;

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

/** A rate of tax that no account for revenue is there for, with the country of the buyers. */
const Unplaced = Schema.Struct({ rate: Rate, country: Schema.NullOr(CountryCode) });

/** A month with what was booked in it. Months with nothing are left out. */
export const BooksMonth = Schema.Struct({
  month: Month,
  /** Each invoice and note, each payment and refund, and credit that was given or used. */
  entries: Schema.Int,
  /** Those that were not handed over yet. */
  open: Schema.Int,
  /** Why some of these cannot be written into a file yet, with how many that keeps out. */
  unplaced: Schema.Array(Schema.Struct({ ...Unplaced.fields, entries: Schema.Int })),
  /** When some were handed over the last time. */
  handedAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type BooksMonth = typeof BooksMonth.Type;

/**
 * How it stands with a month: some rates have no account, it is still going on, something came in after the rest was
 * handed over, nothing was handed over yet, or all of it was.
 */
export const BooksState = Schema.Literals(["unplaced", "running", "changed", "open", "handed"]);
export type BooksState = typeof BooksState.Type;

export const stateOf = ({ handedAt, month, open, unplaced }: BooksMonth, today: CalendarDate): BooksState =>
  Array.isReadonlyArrayNonEmpty(unplaced)
    ? "unplaced"
    : month === monthOf(today)
      ? "running"
      : open === 0
        ? "handed"
        : handedAt === null
          ? "open"
          : "changed";

export const BooksYearFilter = Schema.Struct({ year: Schema.optionalKey(Year) });

/** The months of a year, the newest first. */
export const BooksYear = Schema.Struct({
  /** Whether the settings say which accounts there are. Without them there are no files. */
  isSetUp: Schema.Boolean,
  year: Year,
  /** The year in which the books begin. Nothing if they are empty. */
  first: Schema.NullOr(Year),
  months: Schema.Array(BooksMonth),
});
export type BooksYear = typeof BooksYear.Type;

/** What was handed over at once. Its files stay as they were, whatever is booked or set later. */
export const BooksHandover = Schema.Struct({
  id: BooksHandoverId,
  handedAt: Schema.DateTimeUtc,
  /** Who said so, unless they are no longer there. */
  admin: Schema.NullOr(Schema.String),
  entries: Schema.Int,
});
export type BooksHandover = typeof BooksHandover.Type;

/** What a month comes to. */
export const BooksMonthView = Schema.Struct({
  ...BooksMonth.fields,
  /** What came in, went back and was kept by providers, once in each currency. */
  money: Schema.Array(Schema.Struct({ received: Money, refunded: Money, fees: Money })),
  /** The newest first. */
  handovers: Schema.Array(BooksHandover),
});
export type BooksMonthView = typeof BooksMonthView.Type;

/** An amount that leaves one account and arrives at another. */
const Posting = Schema.Struct({ text: Schema.String, debit: AccountNumber, credit: AccountNumber, amount: Money });

/** Something that was booked, with its postings. */
export const BooksEntry = Schema.Struct({
  id: BookedId,
  day: CalendarDate,
  /** The number of the document, or the reference of the payment. Empty if it has none. */
  document: Schema.String,
  /** The invoice or the transaction, if it is about one. */
  about: Schema.NullOr(Related),
  customer: Schema.Struct({ id: CustomerId, name: Schema.String }),
  /** Whether it was handed over. */
  isHanded: Schema.Boolean,
  /** Empty as long as its rate has no account. */
  postings: Schema.Array(Posting),
  unplaced: Schema.NullOr(Schema.Struct({ ...Unplaced.fields, amount: Money })),
});
export type BooksEntry = typeof BooksEntry.Type;

/** Which entries of a month a list has. */
export const BooksEntryFilter = Schema.Struct({
  only: Schema.optionalKey(Schema.Literal("open")),
  before: Schema.optionalKey(BookedId),
});
export type BooksEntryFilter = typeof BooksEntryFilter.Type;
