/** What banks tell of the operator's own accounts: the money that came, and which payments of customers it was. */
import { Array, Effect, Schema } from "effect";

import { Positive } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { BankAccountId, BankEntryId, CustomerId, InvoiceId, TransactionId } from "./Ids.ts";
import { DayOrder, DecimalMark } from "./Imports.ts";
import { Money } from "./Money.ts";
import { expects, fitting } from "./Problem.ts";
import { CustomerName, InvoiceName } from "./Reference.ts";
import { SettlementName } from "./Settlements.ts";
import { some } from "./Several.ts";
import { CurrencyCode, Line, OptionalLine } from "./Text.ts";

/**
 * How a bank writes its statements: as ISO 20022 has them in XML, of a day, of the day so far or of bookings, as SWIFT has
 * them, or as a table for spreadsheets.
 */
export const StatementFormat = Schema.Literals(["CAMT.053", "CAMT.052", "CAMT.054", "MT940", "CSV"]);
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

/**
 * What stands in a column of a table. An amount has its sign, or a column beside it says whether the money came or went, or
 * what came and what went have a column each.
 */
export const StatementColumn = Schema.Literals([
  "bookedOn",
  "amount",
  "income",
  "expense",
  "direction",
  "currency",
  "party",
  "partyAccount",
  "text",
  "reference",
  "account",
]);
export type StatementColumn = typeof StatementColumn.Type;

const layout = {
  /** What stands in each column, from the first one on, or nothing that matters. Several can have parts of the text. */
  columns: Schema.Array(Schema.NullOr(StatementColumn)).check(Schema.isMaxLength(200)),
  days: DayOrder,
  decimal: DecimalMark,
  /** The number of the account at the bank. It is not needed if a column has it. */
  account: OptionalLine,
  /** The currency of the account, in ISO 4217. It is not needed if a column has it. */
  currency: Schema.NullOr(CurrencyCode),
};

/** How a table is read, as far as that is known. */
export const StatementDraft = Schema.Struct(layout);
export type StatementDraft = typeof StatementDraft.Type;

const has = ({ columns }: Pick<StatementDraft, "columns">, column: StatementColumn) => Array.contains(columns, column);

/** Whether it is known which columns have the day and the amount, without which nothing is a payment. */
export const tellsPayments = (draft: Pick<StatementDraft, "columns">): boolean =>
  has(draft, "bookedOn") && (has(draft, "amount") || (has(draft, "income") && has(draft, "expense")));

/** How a table is read. Every bank has columns of its own. */
export const StatementLayout = StatementDraft.check(
  Schema.makeFilter(({ columns }) => {
    const once = Array.filter(columns, (column) => column !== null && column !== "text");
    return Array.dedupe(once).length === once.length || { path: ["columns"], issue: "each column only once" };
  }, expects("unique")),
  fitting("columns", "statement_columns", tellsPayments),
  fitting("account", "some_text", (draft) => has(draft, "account") || draft.account !== ""),
  fitting("currency", "currency", (draft) => has(draft, "currency") || draft.currency !== null),
);
export type StatementLayout = typeof StatementLayout.Type;

/** A file that is a table, which says less of itself than the others. */
export const StatementTable = Schema.Struct({
  /** What the file calls its columns, and what stands in them first. Either can be empty. */
  columns: Schema.Array(Schema.Struct({ name: Schema.String, example: Schema.String })),
  /** How it is read: as the last file with these columns was, or as their names and what is in them suggest. */
  layout: StatementDraft,
  /** Whether a file with these columns was read before. */
  isKnown: Schema.Boolean,
});
export type StatementTable = typeof StatementTable.Type;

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

/** The same for a file, of which a table has to be explained. */
export const StatementInput = Schema.Struct({
  ...StatementReading.fields,
  /** How the file is read if it is a table. It is known for the next one with the same columns then. */
  layout: Schema.NullOr(StatementLayout).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
});
export type StatementInput = typeof StatementInput.Type;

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
  /** The accounts that it is about. There are none as long as nobody knows how to read it. */
  accounts: Schema.Array(StatementView),
  /** What is in it if it is a table. */
  table: Schema.NullOr(StatementTable),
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
  /** What a payment provider sent with it, for payments that are in the books already. */
  settlement: Schema.NullOr(SettlementName),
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
