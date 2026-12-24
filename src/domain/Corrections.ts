/**
 * What corrects an invoice. Nothing on an invoice changes once it is issued:
 * a credit note takes something of it back, and a debit note adds to it.
 */
import { Array, Schema, Struct } from "effect";

import * as Amount from "./Amount.ts";
import { CalendarDate, Year } from "./CalendarDate.ts";
import { Format } from "./Electronic.ts";
import { CorrectionId, CustomerId, InvoiceId, InvoiceItemId, TransactionId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { PaymentView } from "./Payments.ts";
import { expects } from "./Problem.ts";
import { Rate } from "./Rate.ts";
import { CustomerName, InvoiceName } from "./Reference.ts";
import * as Tax from "./Tax.ts";
import { Line, OptionalLine } from "./Text.ts";
import { CorrectionKind } from "./Vocabulary.ts";

/** A credit note or debit note, with an amount in the currency of its invoice. The amounts of both are positive. */
export const CorrectionView = Schema.Struct({
  id: CorrectionId,
  kind: CorrectionKind,
  number: Schema.String,
  issuedOn: CalendarDate,
  reason: Schema.String,
  total: Amount.Amount,
});
export type CorrectionView = typeof CorrectionView.Type;

/** A line in a list of corrections, with the invoice that it corrects. */
export const CorrectionEntry = Schema.Struct({
  ...CorrectionView.fields,
  total: Money,
  invoice: Schema.Struct({ id: InvoiceId, number: Schema.String }),
});
export type CorrectionEntry = typeof CorrectionEntry.Type;

export const StaffCorrectionEntry = Schema.Struct({ ...CorrectionEntry.fields, customer: CustomerName });
export type StaffCorrectionEntry = typeof StaffCorrectionEntry.Type;

/** What a customer finds in the list of what changed after an invoice: notes, and money that went back without one. */
export const OwnCorrectionKind = Schema.Literals([...CorrectionKind.literals, "refund"]);
export type OwnCorrectionKind = typeof OwnCorrectionKind.Type;

/** Where that went what was taken back. */
export const Destination = Schema.TaggedUnion({
  /** Less has to be paid for the invoice. */
  Invoice: {},
  /** It is credit of the account. */
  Credit: {},
  /** The money went back in the way in which it was paid. */
  Refund: Struct.pick(PaymentView.fields, ["gateway", "method"]),
});
export type Destination = typeof Destination.Type;

export const OwnCorrectionEntry = Schema.Struct({
  id: Schema.Union([CorrectionId, TransactionId]),
  kind: OwnCorrectionKind,
  /** The number of the note, or what the payment provider calls the refund. */
  number: Schema.String,
  issuedOn: CalendarDate,
  /** The invoice that it is about. A refund of money that no invoice got is about none. */
  invoice: Schema.NullOr(InvoiceName),
  /** Empty if nobody gave one. */
  reason: Schema.String,
  /** What was given back is negative, and what a debit note adds is not. A refund is without what a note tells of it. */
  amount: Money,
  /** Nothing for a debit note, which is paid with its invoice. */
  destination: Schema.NullOr(Destination),
});
export type OwnCorrectionEntry = typeof OwnCorrectionEntry.Type;

export const OwnCorrectionSelection = Schema.Struct({
  kind: Schema.optionalKey(OwnCorrectionKind),
  /** A part of a number, or of the number of the invoice. */
  search: Schema.optionalKey(OptionalLine),
  /** The year in which it was issued. */
  year: Schema.optionalKey(Year),
});
export type OwnCorrectionSelection = typeof OwnCorrectionSelection.Type;

export const OwnCorrectionFilter = Schema.Struct({
  ...OwnCorrectionSelection.fields,
  before: Schema.optionalKey(OwnCorrectionEntry.fields.id),
});
export type OwnCorrectionFilter = typeof OwnCorrectionFilter.Type;

/** What the documents of this year come to, and the years to choose from. */
export const OwnCorrectionSummary = Schema.Struct({
  credited: Money,
  added: Money,
  /** The money that went back, with a credit note or without. */
  refunded: Money,
  /** The years in which there is something, the latest first. */
  years: Schema.Array(Year),
});
export type OwnCorrectionSummary = typeof OwnCorrectionSummary.Type;

/** The columns of the list as a file. */
export const OwnCorrectionColumn = Schema.Literals([
  "issuedOn",
  "kind",
  "number",
  "invoice",
  "reason",
  "destination",
  "amount",
]);
export type OwnCorrectionColumn = typeof OwnCorrectionColumn.Type;

/** What a part of an invoice came to before a note, and what it comes to since. */
const Changed = Schema.Struct({ was: Amount.Amount, now: Amount.Amount });

/** A credit note or debit note with its lines, and what it changed about its invoice. */
export const OwnCorrectionView = Schema.Struct({
  ...OwnCorrectionEntry.fields,
  id: CorrectionId,
  kind: CorrectionKind,
  lines: Schema.Array(Schema.Struct({ description: Schema.String, amount: Amount.Amount })),
  subtotal: Changed,
  taxes: Schema.Array(Schema.Struct({ ...Changed.fields, name: Schema.String, rate: Rate })),
  total: Changed,
  /** The format of its e-invoice, if there is one. */
  einvoice: Schema.NullOr(Format),
});
export type OwnCorrectionView = typeof OwnCorrectionView.Type;

export const StaffCorrectionFilter = Schema.Struct({
  kind: Schema.optionalKey(CorrectionKind),
  before: Schema.optionalKey(CorrectionId),
  /** Part of a number or of the name of a customer. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
});
export type StaffCorrectionFilter = typeof StaffCorrectionFilter.Type;

/**
 * What becomes of the time that lines were for if they are taken back whole:
 * the customer has it without paying, or it is invoiced again, though not
 * before a service or domain is set up. Nothing if they are for no time.
 */
export const TimeLeft = Schema.NullOr(Schema.Literals(["waived", "rebilled"]));
export type TimeLeft = typeof TimeLeft.Type;

const distinct = Schema.makeFilter(
  (lines: ReadonlyArray<{ readonly id: string }>) =>
    Array.dedupe(Array.map(lines, Struct.get("id"))).length === lines.length,
  expects("unique"),
);

/** What of a line no credit note took back. */
export const restOf = ({
  amount,
  credited,
}: {
  readonly amount: Amount.Amount;
  readonly credited: Amount.Amount;
}): Amount.Amount => Amount.subtract(amount, credited);

/** What staff take back of the lines of an invoice. */
export const CreditNoteInput = Schema.Struct({
  /** How much of each line, with the sign that the line has. */
  lines: Schema.Array(Schema.Struct({ id: InvoiceItemId, amount: Amount.NotZero })).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(200),
    distinct,
  ),
  /** Is printed on the note. */
  reason: Line,
  time: TimeLeft,
  /** Whether the customer gets the note by mail. */
  notify: Schema.Boolean,
});
export type CreditNoteInput = typeof CreditNoteInput.Type;

/** What staff add to an invoice. */
export const DebitNoteInput = Schema.Struct({
  lines: Schema.Array(Schema.Struct({ description: Line, amount: Amount.Positive, taxable: Schema.Boolean })).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(200),
  ),
  reason: Line,
  /** The day until which the customer has time to pay what is open then. */
  due: CalendarDate,
  notify: Schema.Boolean,
});
export type DebitNoteInput = typeof DebitNoteInput.Type;

type Kept = Tax.Totals & { readonly kind: CorrectionKind };

const combined =
  (combine: (self: Amount.Amount, that: Amount.Amount) => Amount.Amount) =>
  (self: Tax.Totals, that: Tax.Totals): Tax.Totals => ({
    subtotal: combine(self.subtotal, that.subtotal),
    tax1: combine(self.tax1, that.tax1),
    tax2: combine(self.tax2, that.tax2),
    total: combine(self.total, that.total),
  });
const plus = combined(Amount.sum);
const minus = combined(Amount.subtract);

/** What an invoice comes to after everything that corrects it. */
export const corrected = (invoice: Tax.Totals, corrections: ReadonlyArray<Kept>): Tax.Totals =>
  Array.reduce(corrections, Struct.pick(invoice, ["subtotal", "tax1", "tax2", "total"]), (totals, correction) =>
    (correction.kind === "debit_note" ? plus : minus)(totals, correction),
  );

/**
 * What a credit note over some lines comes to. Its taxes are those left on the
 * invoice less those of the lines that it leaves. Taxes rounded on the taken
 * lines alone would not add up to those of the invoice, and could leave more
 * tax than what is left costs, or tax on lines that are not taxed.
 */
export const creditOf = (
  policy: Tax.Policy,
  left: Tax.Totals,
  taken: ReadonlyArray<Tax.Line>,
  kept: ReadonlyArray<Tax.Line>,
): Tax.Totals => {
  const { subtotal, total } = Tax.compute(policy, taken);
  const after = Tax.compute(policy, kept);
  // A note for an amount spreads the taxes otherwise, so what is left may differ from them by what was rounded. A note
  // takes back no less tax than nothing, and none that its lines do not cost.
  const tax1 = Amount.max(Amount.zero, Amount.subtract(left.tax1, after.tax1));
  const tax2 = Amount.max(Amount.zero, Amount.subtract(left.tax2, after.tax2));
  if (!policy.inclusive) return { subtotal, tax1, tax2, total: Amount.sum(subtotal, Amount.sum(tax1, tax2)) };
  const within1 = Amount.min(tax1, Amount.max(Amount.zero, total));
  const within2 = Amount.min(tax2, Amount.max(Amount.zero, Amount.subtract(total, within1)));
  return { subtotal: Amount.subtract(total, Amount.sum(within1, within2)), tax1: within1, tax2: within2, total };
};

/**
 * The credit note for an amount that is paid back: the same part of the taxes
 * and of each line. What is left of the lines has to come to what is left of
 * the invoice, and the amount to less than that.
 */
export const creditFor = (
  amount: Amount.Amount,
  left: Tax.Totals,
  inclusive: boolean,
  lines: ReadonlyArray<Amount.Amount>,
): { readonly totals: Tax.Totals; readonly lines: ReadonlyArray<Amount.Amount> } => {
  const tax1 = Amount.scale(left.tax1, amount, left.total);
  const tax2 = Amount.scale(left.tax2, amount, left.total);
  const subtotal = Amount.subtract(amount, Amount.sum(tax1, tax2));
  const [taken, whole] = inclusive ? [amount, left.total] : [subtotal, left.subtotal];
  return { totals: { subtotal, tax1, tax2, total: amount }, lines: Amount.shares(taken, lines, whole) };
};
