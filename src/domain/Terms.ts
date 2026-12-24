/** What is agreed with one customer apart from all others. Each term holds or does not. */
import { Schema, Struct } from "effect";

export const Terms = Schema.Struct({
  /** Pays no taxes. */
  taxExempt: Schema.Boolean,
  /** Pays by hand, even if there is a payment method that could be charged. */
  chargeExempt: Schema.Boolean,
  /** Reminded before an invoice is due, and not told of it afterwards. */
  noticeExempt: Schema.Boolean,
  /** Pays no late fees. */
  lateFeeExempt: Schema.Boolean,
  /** Never suspended or ended for not paying. */
  overdueExempt: Schema.Boolean,
  /** Whether each service and each domain is renewed with an invoice of its own. */
  separateInvoices: Schema.Boolean,
  /** Whether lines of an invoice that are alike are shown one by one. */
  separateLines: Schema.Boolean,
  /** Never marked as inactive by itself. */
  staysActive: Schema.Boolean,
});
export type Terms = typeof Terms.Type;

/** What staff change of them. What is left out stays as it is. */
export const TermsChange = Terms.mapFields(Struct.map(Schema.optionalKey));
export type TermsChange = typeof TermsChange.Type;

export const Term = Schema.Literals(Struct.keys(Terms.fields));
export type Term = typeof Term.Type;

/** Those that can hold for everyone in a group too, whatever their own account says. */
export const GroupTerms = Terms.mapFields(Struct.pick(["overdueExempt", "separateInvoices", "separateLines"]));
export const GroupTerm = Schema.Literals(Struct.keys(GroupTerms.fields));
export type GroupTerm = typeof GroupTerm.Type;
