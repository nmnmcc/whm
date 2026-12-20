/** What the daily work does, and what it has done on each day. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { DailyEntryId, DomainId, TicketId } from "./Ids.ts";
import { Trouble } from "./Job.ts";
import { CustomerName, InvoiceName, OrderName, ServiceName } from "./Reference.ts";
import { TicketNumber } from "./Support.ts";
import { HostName } from "./Text.ts";
import { DomainStatus, ServiceStatus, TicketStatus } from "./Vocabulary.ts";

/** Each thing that is done, in this order. What is raised first can be charged on the same day. */
export const DailyTask = Schema.Literals([
  "tax_rates",
  "invoice",
  "charge",
  "remind",
  "late_fee",
  "end",
  "suspend",
  "terminate",
  "withdraw",
  "expire",
  "renew",
  "compare",
  "tax_ids",
  "close",
  "follow_up",
  "delete",
]);
export type DailyTask = typeof DailyTask.Type;

export const DailyCount = Schema.Struct({ task: DailyTask, done: Schema.Int, failed: Schema.Int });
export type DailyCount = typeof DailyCount.Type;

/** When the daily work has ended the last time, and whether it should have ended again since. */
export const DailyState = Schema.Struct({ endedAt: Schema.NullOr(Schema.DateTimeUtc), isLate: Schema.Boolean });

/** A day on which the daily work was done. */
export const DailySummary = Schema.Struct({
  day: CalendarDate,
  /** When it began the last time, and when it ended. It is under way, or was broken off, if it began after that. */
  beganAt: Schema.DateTimeUtc,
  endedAt: Schema.NullOr(Schema.DateTimeUtc),
  /** Only what there was something to do for. */
  counts: Schema.Array(DailyCount),
});
export type DailySummary = typeof DailySummary.Type;

/** What something was done for, as it is now. */
export const DailySubject = Schema.TaggedUnion({
  Customer: { customer: CustomerName },
  Invoice: { invoice: InvoiceName, customer: CustomerName },
  Order: { order: OrderName, customer: CustomerName },
  Service: { service: ServiceName, status: ServiceStatus, customer: CustomerName },
  Domain: { id: DomainId, name: HostName, status: DomainStatus, customer: CustomerName },
  /** People without an account have tickets as well. */
  Ticket: {
    id: TicketId,
    number: TicketNumber,
    subject: Schema.String,
    status: TicketStatus,
    customer: Schema.NullOr(CustomerName),
  },
});
export type DailySubject = typeof DailySubject.Type;

export const DailyEntry = Schema.Struct({
  id: DailyEntryId,
  task: DailyTask,
  /** Missing if it was not even found out what there is to do. */
  subject: Schema.NullOr(DailySubject),
  /** Why it was not done. */
  trouble: Schema.NullOr(Trouble),
});
export type DailyEntry = typeof DailyEntry.Type;

export const DailyFilter = Schema.Struct({ before: Schema.optionalKey(CalendarDate) });
export type DailyFilter = typeof DailyFilter.Type;

export const DailyEntryFilter = Schema.Struct({
  task: Schema.optionalKey(DailyTask),
  /** Without this, what was done is listed too. */
  only: Schema.optionalKey(Schema.Literal("failed")),
  before: Schema.optionalKey(DailyEntryId),
});
export type DailyEntryFilter = typeof DailyEntryFilter.Type;
