/** What the rules that wait in the draft would do to the invoices that are unpaid, beside what is done by those that hold. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { InvoiceId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { FlowStep } from "./Pursuit.ts";
import { CustomerName, InvoiceName, ServiceName } from "./Reference.ts";

/** An invoice whose services would be suspended on another day. */
export const MovedSuspension = Schema.Struct({
  ...InvoiceName.fields,
  customer: CustomerName,
  services: Schema.Array(ServiceName),
  /** The day by the rules that hold, or `null` if nothing is suspended. */
  now: Schema.NullOr(CalendarDate),
  /** The day once the draft is published. */
  drafted: Schema.NullOr(CalendarDate),
});
export type MovedSuspension = typeof MovedSuspension.Type;

export const MovedSuspensionFilter = Schema.Struct({
  /** Begins after this invoice, of which the list goes back to the oldest. */
  before: Schema.optionalKey(InvoiceId),
});
export type MovedSuspensionFilter = typeof MovedSuspensionFilter.Type;

/** Something that is done, and the day on which it is. */
export const Planned = Schema.Struct({ step: FlowStep, on: CalendarDate });
export type Planned = typeof Planned.Type;

/** An unpaid invoice with everything that is done about it if nobody ever pays it, and what was done already. */
export const InvoiceSimulation = Schema.Struct({
  ...InvoiceName.fields,
  customer: CustomerName,
  services: Schema.Array(ServiceName),
  dueOn: CalendarDate,
  /** What is still to be paid. */
  balance: Money,
  /** By the rules that hold. */
  now: Schema.Array(Planned),
  /** Once the draft is published. */
  drafted: Schema.Array(Planned),
});
export type InvoiceSimulation = typeof InvoiceSimulation.Type;
