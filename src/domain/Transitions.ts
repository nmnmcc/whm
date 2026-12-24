/**
 * What becomes of services because somebody has asked for it: they get another plan, term or other options, or they end.
 * Both are in one list, by the day on which it happens.
 */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { Cycle } from "./Cycle.ts";
import { CustomerId, DomainId, ServiceId, TransitionId } from "./Ids.ts";
import { Money } from "./Money.ts";
import { ordering } from "./Page.ts";
import { CustomerName, InvoiceName, ServiceName } from "./Reference.ts";
import { ChosenOption } from "./Services.ts";
import { HostName, OptionalLine } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { ActorKind, EndCause } from "./Vocabulary.ts";

export const TransitionKind = Schema.Literals(["change", "cancellation"]);
export type TransitionKind = typeof TransitionKind.Type;

/** How far one is: `scheduled` for a day, `unpaid` until its invoice is paid, `done` or `withdrawn`. */
export const TransitionState = Schema.Literals(["scheduled", "unpaid", "done", "withdrawn"]);
export type TransitionState = typeof TransitionState.Type;

/** Those in a state. The `open` ones are scheduled or unpaid. */
export const TransitionPart = Schema.Literals(["open", ...TransitionState.literals]);
export type TransitionPart = typeof TransitionPart.Type;

/** What a service is, or becomes: so many of a product with some options, and what that costs in each cycle. */
export const ServicePlan = Schema.Struct({
  product: TranslatedLine,
  quantity: Schema.Int,
  options: Schema.Array(ChosenOption),
  cycle: Cycle,
  recurring: Money,
});
export type ServicePlan = typeof ServicePlan.Type;

export const Transition = Schema.TaggedUnion({
  Change: { from: ServicePlan, to: ServicePlan },
  Cancellation: {
    plan: ServicePlan,
    cause: EndCause,
    /** In the words of the customer, or as staff have noted it. */
    reason: Schema.String,
  },
});
export type Transition = typeof Transition.Type;

export const TransitionEntry = Schema.Struct({
  id: TransitionId,
  what: Transition,
  service: ServiceName,
  customer: CustomerName,
  /** Who has asked for it. */
  askedBy: ActorKind,
  state: TransitionState,
  /** The day on which it happens or has happened. Nothing for one that was withdrawn. */
  day: Schema.NullOr(CalendarDate),
  /** The day on which it was withdrawn, if that is known. */
  withdrawnOn: Schema.NullOr(CalendarDate),
  /** What was billed for the change. Nothing for a cancellation, and for a change that another customer had to pay. */
  due: Schema.NullOr(Money),
  /** By how much the income of a month changes with it. It is negative if that becomes less, and zero if it was withdrawn. */
  monthly: Money,
  createdAt: Schema.DateTimeUtc,
});
export type TransitionEntry = typeof TransitionEntry.Type;

/** What ends together with a service, and the first day on which it is not there any more. */
export const Ending = Schema.TaggedUnion({
  /** What its panel has for it, and how much space that takes up if the panel tells it. */
  Account: { domain: Schema.NullOr(HostName), diskMegabytes: Schema.NullOr(Schema.Finite), on: CalendarDate },
  Addon: { service: ServiceName, cycle: Cycle, recurring: Money, on: CalendarDate },
  /** The registration of its domain, which is not renewed any more. */
  Domain: { id: DomainId, name: HostName, on: CalendarDate },
});
export type Ending = typeof Ending.Type;

export const TransitionView = Schema.Struct({
  ...TransitionEntry.fields,
  invoice: Schema.NullOr(InvoiceName),
  /** Whether it can still be taken back. A change cannot once its first period is billed. */
  isRevocable: Schema.Boolean,
  /** What ends together with the service, for a cancellation. */
  endings: Schema.Array(Ending),
});
export type TransitionView = typeof TransitionView.Type;

/** So many days back the lists of recent ones reach. */
export const TransitionSpan = Schema.Literals(["30", "90", "365"]);
export type TransitionSpan = typeof TransitionSpan.Type;

const narrowing = {
  /** Part of a domain, of a product, or of what customers are found by. */
  search: Schema.optionalKey(OptionalLine),
  customerId: Schema.optionalKey(CustomerId),
  serviceId: Schema.optionalKey(ServiceId),
};

/** By the day on which something happens: what comes next first, and of what is over the latest. */
export const TransitionOrder = ordering({
  traits: { day: "number" },
  usual: { by: "day", isDescending: true },
});

export const TransitionFilter = Schema.Struct({
  ...narrowing,
  kind: Schema.optionalKey(TransitionKind),
  state: Schema.optionalKey(TransitionPart),
  /** Only what happened in so many days until today, and all that is still to come. */
  days: Schema.optionalKey(TransitionSpan),
  before: TransitionOrder.fields.before,
});
export type TransitionFilter = typeof TransitionFilter.Type;

export const TransitionCountsFilter = Schema.Struct(narrowing);
export type TransitionCountsFilter = typeof TransitionCountsFilter.Type;

/** How many there are in each part of the list. Of the two kinds only those of the last 30 days and all to come are counted. */
export const TransitionCounts = Schema.Struct({
  open: Schema.Int,
  cancellations: Schema.Int,
  changes: Schema.Int,
  done: Schema.Int,
});
export type TransitionCounts = typeof TransitionCounts.Type;
