/**
 * The statement of an account: what a customer owed when a span began, every
 * change in it, and what they owe when it ends. It is written from the books,
 * so that it says what they say.
 */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { CreditReason } from "./Credit.ts";
import { InvoiceId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { Span } from "./Spans.ts";

const Invoice = { invoiceId: InvoiceId, invoice: Schema.String };

/** What changed what a customer owes. */
export const Change = Schema.TaggedUnion({
  /** An invoice was issued. What it sells of credit is paid in advance, and is not owed. */
  Invoiced: Invoice,
  /** It is withdrawn, and owed no more. */
  Cancelled: Invoice,
  Paid: Invoice,
  /** Money went back to the customer. */
  PaidBack: Invoice,
  /** Less is charged for a paid invoice, as money went back for it or became credit. */
  Reduced: Invoice,
  /** Credit that was given or taken for no invoice. */
  Granted: { reason: CreditReason },
});
export type Change = typeof Change.Type;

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
