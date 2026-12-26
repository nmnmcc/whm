/** What something that staff are about to do brings with it. They see it before they do it. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Money } from "./Money.ts";
import { CustomerName, InvoiceName, ServiceName } from "./Reference.ts";
import { Email } from "./Text.ts";

export const Consequence = Schema.TaggedUnion({
  /** So much paid work that was proposed in tickets is deleted, as nobody else is to accept it. */
  Proposals: { count: Schema.Int },
  /** So many tickets are deleted. */
  Tickets: { count: Schema.Int },
  /** So many messages of tickets are changed, or deleted with their ticket. */
  Messages: { count: Schema.Int },
  /** So many mails that wsctl has kept, sent or received, are changed or deleted. */
  Copies: { count: Schema.Int },
  /** So many files are deleted. */
  Files: { count: Schema.Int },
  /** So many mails go out. */
  Mails: { count: Schema.Int },
  /** Nobody has to pay an invoice any more, or only so much less of it. */
  Relief: { invoice: InvoiceName, by: Money, isWhole: Schema.Boolean },
  /**
   * So much is left to pay of an invoice, as credit or money pays more of it than before, or less: at once, or on a later
   * day. Nothing was left before either if it stays paid.
   */
  Settled: { invoice: InvoiceName, from: Money, to: Money, on: Schema.optionalKey(CalendarDate) },
  /** An invoice that was paid is owed again, with so much to pay. */
  Owed: { invoice: InvoiceName, of: Money },
  /** An invoice is not charged by itself any more, which was to happen on a day. */
  Uncharged: { invoice: InvoiceName, on: CalendarDate },
  /** The credit of the customer is another one than before. */
  Credit: { from: Money, to: Money },
  /** Two accounts that become one can be split again up to this day. */
  Splittable: { until: CalendarDate },
  /** A customer gets an invoice of so much. */
  Bill: { customer: CustomerName, of: Money },
  /** So much is taken back of an invoice that was paid, with a credit note. */
  CreditNote: { number: Schema.String, of: Money },
  /** So many changes to invoices, for whoever may not see what customers owe: without numbers and sums. */
  Invoices: { count: Schema.Int },
  /** Somebody becomes a customer. */
  Customer: { name: Schema.String, email: Email },
  /** A service is billed from a day on, first with so much. */
  Renewal: { service: ServiceName, day: CalendarDate, of: Money },
  /** A service is suspended on another day than before if nobody pays. Without a day it goes on. */
  Suspension: { service: ServiceName, from: Schema.NullOr(CalendarDate), to: Schema.NullOr(CalendarDate) },
});
export type Consequence = typeof Consequence.Type;

export const Consequences = Schema.Array(Consequence);
export type Consequences = typeof Consequences.Type;
