/** Paid work in a ticket. Staff bill it at once, or the customer accepts or declines it before anything of it is done. */
import { Schema } from "effect";

import * as Amount from "./Amount.ts";
import { costOf, Worth } from "./Billables.ts";
import * as CalendarDate from "./CalendarDate.ts";
import { TicketFeeId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Currency, Money } from "./Money.ts";
import { QuoteLine } from "./Quotes.ts";
import { Charged, Policy } from "./Tax.ts";
import { Line, Notes } from "./Text.ts";
import { Invoicing } from "./Vocabulary.ts";

/** For how many days a customer can accept what staff have proposed. */
export const validity = 14;

/** What is paid for, and what becomes of it once it is accepted. */
export const FeeTerms = Schema.TaggedUnion({
  /** An amount becomes a billable item. */
  Fixed: { amount: Amount.Price, invoicing: Invoicing },
  /** Hours become a project, on which no more is billed than they come to. */
  Hours: Worth.cases.Hours.fields,
});
export type FeeTerms = typeof FeeTerms.Type;

/** Work for the customer of a ticket, and whether they are asked before it is billed. */
export const TicketBill = Schema.Struct({
  /** What the work is, as it stands on the invoice, or as the name of the project. */
  description: Line,
  terms: Schema.TaggedUnion({
    /** Some pieces at a price each become a billable item. */
    Fixed: { unitPrice: QuoteLine.fields.unitPrice, quantity: QuoteLine.fields.quantity, invoicing: Invoicing },
    /** Hours become a project, on which no more is billed than they come to. */
    Hours: FeeTerms.cases.Hours.fields,
  }),
  taxable: Schema.Boolean,
  /** What the customer gets a mail about, and can accept for 14 days. Without it they are not asked. */
  offer: Schema.NullOr(
    Schema.Struct({
      /** What belongs to the work. */
      details: Notes,
      /** The day on which it is to be done. */
      dueOn: Schema.NullOr(CalendarDate.CalendarDate),
    }),
  ),
});
export type TicketBill = typeof TicketBill.Type;

/** What something comes to that is billed in a ticket. */
export const amountOf: (terms: TicketBill["terms"]) => Amount.Amount = TicketBill.fields.terms.match({
  Fixed: ({ quantity, unitPrice }) => Amount.times(unitPrice, quantity),
  Hours: (hours) => costOf(hours),
});

/** Who pays for what is billed in a ticket, for staff who are about to bill it. */
export const TicketPayer = Schema.Struct({
  currency: Currency,
  /** The language in which they read what it is. */
  language: Language,
  taxes: Policy,
  /** The day on which their next invoice is issued by itself, if there will be one. */
  nextInvoiceOn: Schema.NullOr(CalendarDate.CalendarDate),
});
export type TicketPayer = typeof TicketPayer.Type;

/** What was said of it: nothing yet, yes or no, or that staff have taken it back. */
export const FeeState = Schema.Literals(["offered", "accepted", "declined", "withdrawn"]);
export type FeeState = typeof FeeState.Type;

/** The same for whoever reads it. Nobody can accept what has expired. */
export const FeeStanding = Schema.Literals([...FeeState.literals, "expired"]);
export type FeeStanding = typeof FeeStanding.Type;

/** What a ticket says of it. */
export const FeeEntry = Schema.Struct({
  id: TicketFeeId,
  description: Schema.String,
  /** What it comes to with taxes. Of hours it is the most that they cost. */
  total: Money,
  standing: FeeStanding,
  /** The last day on which it can be accepted. */
  validUntil: CalendarDate.CalendarDate,
  /** The member of staff who has proposed it, if they are still there. */
  proposer: Schema.NullOr(Schema.String),
});
export type FeeEntry = typeof FeeEntry.Type;

/** All that a customer reads before they accept it. */
export const FeeView = Schema.Struct({
  id: TicketFeeId,
  description: Schema.String,
  details: Schema.String,
  terms: FeeTerms,
  dueOn: Schema.NullOr(CalendarDate.CalendarDate),
  standing: FeeStanding,
  validUntil: CalendarDate.CalendarDate,
  proposer: Schema.NullOr(Schema.String),
  currency: Currency,
  subtotal: Amount.Amount,
  taxes: Schema.Array(Charged),
  /** Whether the taxes are a part of the amounts, instead of coming on top. */
  taxInclusive: Schema.Boolean,
  total: Amount.Amount,
  /** The invoice on which it will be if it is accepted now, as far as that is known. */
  invoice: Schema.NullOr(
    Schema.Struct({
      issuedOn: CalendarDate.CalendarDate,
      dueOn: CalendarDate.CalendarDate,
      /** The payment method that is charged by itself. */
      method: Schema.NullOr(Schema.String),
    }),
  ),
});
export type FeeView = typeof FeeView.Type;
