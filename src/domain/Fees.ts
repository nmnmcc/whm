/** Paid work that staff propose in a ticket, which the customer accepts or declines before anything of it is done. */
import { Schema } from "effect";

import * as Amount from "./Amount.ts";
import { Invoicing, Worth } from "./Billables.ts";
import * as CalendarDate from "./CalendarDate.ts";
import { TicketFeeId } from "./Ids.ts";
import { Currency, Money } from "./Money.ts";
import { Charged } from "./Tax.ts";
import { Line, Notes } from "./Text.ts";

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

export const FeeInput = Schema.Struct({
  /** What the work is, as it stands on the invoice, or as the name of the project. */
  description: Line,
  /** What belongs to it. */
  details: Notes,
  terms: FeeTerms,
  taxable: Schema.Boolean,
  /** The day on which it is to be done. */
  dueOn: Schema.NullOr(CalendarDate.CalendarDate),
});
export type FeeInput = typeof FeeInput.Type;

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
