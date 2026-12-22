/** What waits for whoever works in an account, as far as they may do something about it. */
import { Array, Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { DomainEntry } from "./Domains.ts";
import { InvoiceEntry } from "./Invoices.ts";
import { Money } from "./Money.ts";
import { PayMethodView } from "./Payments.ts";
import { QuoteEntry } from "./Quotes.ts";
import { TicketEntry } from "./Support.ts";

/** How many of a kind are named. */
const named = 3;

/** The first of what is alike, and how many there are of it. */
const Some = <S extends Schema.Constraint>(entry: S) =>
  Schema.Struct({ first: Schema.Array(entry), count: Schema.Int });

export const someOf = <A>(all: ReadonlyArray<A>) => ({ first: Array.take(all, named), count: all.length });

export const Waiting = Schema.Struct({
  /** What is to be paid. Left out is what a payment is under way for. */
  payment: Schema.NullOr(
    Schema.Struct({
      balance: Money,
      /** The part whose day has passed, and since when the oldest of it is late. */
      overdue: Schema.NullOr(Schema.Struct({ balance: Money, since: CalendarDate })),
      /** Those that are due first before the others. */
      invoices: Some(Schema.Struct(Struct.pick(InvoiceEntry.fields, ["id", "number", "dueOn", "balance"]))),
    }),
  ),
  /** Domains that their customer loses soon if they do nothing, those that end first before the others. */
  domains: Some(Schema.Struct(Struct.pick(DomainEntry.fields, ["id", "name", "expiresOn", "status"]))),
  /** Tickets in which the next word is with the customer, those with the latest answers before the others. */
  tickets: Some(Schema.Struct(Struct.pick(TicketEntry.fields, ["id", "number", "subject", "lastReplyAt"]))),
  /** Quotes that can still be accepted, those that end first before the others. */
  quotes: Some(Schema.Struct(Struct.pick(QuoteEntry.fields, ["id", "subject", "validUntil"]))),
  /** The payment method that is charged by itself, if it has ended. */
  payMethod: Schema.NullOr(Schema.Struct(Struct.pick(PayMethodView.fields, ["id", "label", "name"]))),
});
export type Waiting = typeof Waiting.Type;
