/** What banks tell of the operator's own accounts: the money that came, and which payments of customers it was. */
import { Schema } from "effect";

import { Positive } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { BankAccountId, BankEntryId, CustomerId, InvoiceId, TransactionId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { CustomerName, InvoiceName } from "./Reference.ts";
import { some } from "./Several.ts";
import { Line, OptionalLine } from "./Text.ts";

/** How a bank writes its statements: as ISO 20022 has them in XML, of a day, of the day so far or of bookings, or as SWIFT has them. */
export const StatementFormat = Schema.Literals(["CAMT.053", "CAMT.052", "CAMT.054", "MT940"]);
export type StatementFormat = typeof StatementFormat.Type;

/** How large the file of a bank can be. */
export const statementMegabytes = 10;

/** An account of the operator at a bank. */
export const BankAccount = Schema.Struct({
  id: BankAccountId,
  /** Its number there, such as an IBAN. */
  number: Schema.String,
  /** What the bank calls it, or its number. */
  name: Schema.String,
  /** The currency of the account, in ISO 4217. */
  currency: Schema.String,
  /** When a statement was read last. */
  readAt: Schema.DateTimeUtc,
});
export type BankAccount = typeof BankAccount.Type;

/** What is done with the money that a file tells of. */
export const StatementReading = Schema.Struct({
  /** The way to pay as which the money is entered into the books. */
  gateway: Line,
  /**
   * Whether money is matched by itself if everything agrees: its text has the numbers of unpaid invoices, whoever paid is
   * known to be their customer, and the amount is what is left to pay of them.
   */
  isAutomatic: Schema.Boolean,
});
export type StatementReading = typeof StatementReading.Type;

/** What a file says of one account, before anything of it is kept. */
export const StatementView = Schema.Struct({
  /** Its number at the bank. */
  number: Schema.String,
  /** What the bank calls it, or its number. */
  name: Schema.String,
  /** The currency of the account, in ISO 4217. */
  currency: Schema.String,
  /** The first day that it is about. */
  from: Schema.NullOr(CalendarDate),
  /** The last day that it is about. */
  until: Schema.NullOr(CalendarDate),
  /** How many payments that came are not known yet. */
  fresh: Schema.Int,
  /** How many are known already from another file. */
  known: Schema.Int,
  /** How many movements took money away. Those are nobody's business here, as wages are among them, and are not kept. */
  outgoing: Schema.Int,
  /** How many nobody can read. */
  unreadable: Schema.Int,
  /** What was done with the last file about this account. */
  former: Schema.NullOr(StatementReading),
});
export type StatementView = typeof StatementView.Type;

/** What is in the file of a bank. */
export const StatementContent = Schema.Struct({
  /** How it is written. */
  format: StatementFormat,
  /** The accounts that it is about. */
  accounts: Schema.Array(StatementView),
});
export type StatementContent = typeof StatementContent.Type;

/** What became of the file of a bank. */
export const StatementOutcome = Schema.Struct({
  /** How many payments that came were not known yet. */
  entered: Schema.Int,
  /** How many of them were matched by themselves. */
  matched: Schema.Int,
});
export type StatementOutcome = typeof StatementOutcome.Type;

/** What became of money that came: nothing yet, a payment in the books, or nothing at all, as it is from no customer. */
export const BankEntryState = Schema.Literals(["open", "matched", "ignored"]);
export type BankEntryState = typeof BankEntryState.Type;

export const BankEntryFilter = Schema.Struct({
  state: Schema.optionalKey(BankEntryState),
  /** Who paid, what they wrote, or how much it was. */
  search: Schema.optionalKey(OptionalLine),
  accountId: Schema.optionalKey(BankAccountId),
  before: Schema.optionalKey(BankEntryId),
});
export type BankEntryFilter = typeof BankEntryFilter.Type;

/** Money that came to an account of the operator. */
export const BankEntryView = Schema.Struct({
  id: BankEntryId,
  account: Schema.Struct({ id: BankAccountId, name: Schema.String }),
  /** The day on which the bank has booked it. */
  bookedOn: CalendarDate,
  amount: Money,
  /** Who paid, as the bank writes them. */
  party: Schema.String,
  /** The account of whoever paid. */
  partyAccount: Schema.String,
  /** What they wrote. */
  text: Schema.String,
  state: BankEntryState,
  /** The payment that it is in the books, and the invoices that it paid. */
  payment: Schema.NullOr(
    Schema.Struct({
      id: TransactionId,
      customer: CustomerName,
      invoices: Schema.Array(InvoiceName),
    }),
  ),
});
export type BankEntryView = typeof BankEntryView.Type;

/** How many there are of each kind. */
export const BankEntryCounts = Schema.Struct({ open: Schema.Int, matched: Schema.Int, ignored: Schema.Int });
export type BankEntryCounts = typeof BankEntryCounts.Type;

/** For what money that came can be. */
export const BankTarget = Schema.TaggedUnion({
  /** An invoice that is not paid, or a draft, which is issued once it gets some of the money. */
  Invoice: {
    ...InvoiceName.fields,
    customer: CustomerName,
    /** What is left to pay. */
    balance: Money,
    /** Whether the text of the money has its number. */
    isNamed: Schema.Boolean,
  },
  /** The credit of a customer. */
  Credit: { customer: CustomerName, credit: Money },
});
export type BankTarget = typeof BankTarget.Type;

export const BankTargetFilter = Schema.Struct({
  /** The money that is to be matched. Without it, the unpaid invoices of all customers are there. */
  entryId: Schema.optionalKey(BankEntryId),
  /** The number of an invoice, a customer, or an amount. With a customer, their drafts and their credit are there too. */
  search: Schema.optionalKey(OptionalLine),
});
export type BankTargetFilter = typeof BankTargetFilter.Type;

/** Whose money it is and what it pays. What no invoice gets becomes credit of the customer. */
export const BankMatch = Schema.Struct({
  entries: some(BankEntryId),
  customerId: CustomerId,
  /** The invoices that it pays, and how much each gets. */
  invoices: Schema.Array(Schema.Struct({ id: InvoiceId, amount: Positive })),
  /** Whether a credit note takes back what is left to pay of these invoices. Otherwise it stays unpaid. */
  waives: Schema.Boolean,
  /** Whether whoever paid is known to be this customer from now on. */
  remembers: Schema.Boolean,
});
export type BankMatch = typeof BankMatch.Type;

/** Money that is from no customer, or that is to be matched after all. */
export const BankEntriesEdit = Schema.Struct({ entries: some(BankEntryId), isIgnored: Schema.Boolean });
export type BankEntriesEdit = typeof BankEntriesEdit.Type;
