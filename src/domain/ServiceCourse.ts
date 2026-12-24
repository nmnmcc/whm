/** What a service costs, when what happens with it, and what it is connected with, for the page that staff have of it. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Doer } from "./History.ts";
import { TicketId } from "./Ids.ts";
import { InvoiceWay } from "./Invoices.ts";
import { Money } from "./Money.ts";
import { InvoiceName } from "./Reference.ts";
import { TicketNumber } from "./Support.ts";
import { Email } from "./Text.ts";

/** What was done about an invoice for a service, or will be. */
export const ServiceStepKind = Schema.Literals([
  "invoice",
  /** A charge that failed. */
  "declined",
  /** An overdue notice. */
  "notice",
  /** Its customer pays by hand until this day. */
  "due",
  "charge",
  "late_fee",
  "suspension",
  "termination",
  /** The next period begins. */
  "renewal",
]);
export type ServiceStepKind = typeof ServiceStepKind.Type;

export const ServiceStep = Schema.Struct({
  kind: ServiceStepKind,
  on: CalendarDate,
  /** The invoice, if it is there already. */
  invoice: Schema.NullOr(InvoiceName),
  /** What is charged or is to be paid. */
  amount: Schema.NullOr(Money),
});
export type ServiceStep = typeof ServiceStep.Type;

export const ServiceCourse = Schema.Struct({
  /** What a period costs with the add-ons that are billed as often, and how much of that are taxes. Nothing if it is never billed again. */
  cost: Schema.NullOr(Schema.Struct({ total: Money, taxes: Money })),
  /** How it is paid. Nothing if its customer pays as they like. */
  way: Schema.NullOr(InvoiceWay),
  /** The first day that is not paid. Nothing if nobody has paid for it yet, or if it is never billed again. */
  paidUntil: Schema.NullOr(CalendarDate),
  /** After how many days it is suspended if its customer does not pay. Nothing if it never is. */
  suspendAfter: Schema.NullOr(Schema.Int),
  /** The day since which something is unpaid without which it should not run. */
  overdueSince: Schema.NullOr(CalendarDate),
  /** What was done about its last invoice, and what comes next if nobody pays and nobody decides otherwise. */
  steps: Schema.Array(ServiceStep),
  /** Who has suspended it, if it is suspended and the log still knows. */
  suspendedBy: Schema.NullOr(Doer),
  /** Who gets the mails about it, and the address of its customer. Nothing if the reader does not see customers. */
  readers: Schema.NullOr(Schema.Struct({ all: Schema.Array(Email), owner: Email })),
  /** When the password of its account was changed last, as far as the log knows, and how long a new one is. */
  password: Schema.Struct({ changedAt: Schema.NullOr(Schema.DateTimeUtc), length: Schema.Int }),
  /** How many invoices have a line for it. */
  invoices: Schema.Int,
  /** The tickets about it that are not done, as far as the reader sees them, the latest first. */
  tickets: Schema.Array(Schema.Struct({ id: TicketId, number: TicketNumber })),
});
export type ServiceCourse = typeof ServiceCourse.Type;
