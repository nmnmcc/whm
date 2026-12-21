/** The books of the operator as files for accountants: a journal for any program, and a batch for DATEV. */
import { Schema } from "effect";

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

/**
 * Whether the files can be made for some days. DATEV takes one fiscal year in a
 * file, and only what is booked in euros.
 */
export const BooksView = Schema.Struct({
  span: Span,
  isSetUp: Schema.Boolean,
  datev: Schema.Literals(["ready", "not_set_up", "two_years"]),
});
export type BooksView = typeof BooksView.Type;
