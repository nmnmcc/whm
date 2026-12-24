/** What waits for the staff, of every kind, in one list. */
import { Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { AdminId, CustomerGroupId } from "./Ids.ts";
import { Task } from "./Job.ts";
import { RecordId } from "./Matter.ts";
import { Money } from "./Money.ts";
import { ordering } from "./Page.ts";
import { PayoutSource } from "./Payouts.ts";
import type { Permission } from "./Permission.ts";
import { InvoiceName } from "./Reference.ts";
import { Hit } from "./Search.ts";
import { Refusals, some } from "./Several.ts";
import { Colleague } from "./Support.ts";
import { OptionalLine } from "./Text.ts";
import { Trouble } from "./Trouble.ts";
import { CancelKind, QueueKind } from "./Vocabulary.ts";

/** Until when something has to be done: on a day, on the clocks of the operator, or at a moment. */
export const Due = Schema.TaggedUnion({
  Day: { day: CalendarDate },
  Moment: { at: Schema.DateTimeUtc },
});
export type Due = typeof Due.Type;

/** What waits, with what has to be known of it before anyone opens it. */
export const Waiting = Schema.TaggedUnion({
  /** The customer has written last. */
  Ticket: {},
  /** Somebody has to look at the order. */
  Order: { invoice: Schema.NullOr(InvoiceName) },
  /** The order is accepted, and the service is not set up yet. */
  Service: {},
  /** A customer wants a service to end. */
  Cancellation: { kind: CancelKind, reason: Schema.String },
  /** An invoice that should have been paid. */
  Invoice: {},
  /** The invoices that should have been paid and that the same administrator looks after, or nobody. */
  Invoices: {
    count: Schema.Int,
    customers: Schema.Int,
    /** What is owed, in the currency of the operator. */
    total: Money,
  },
  /** The registrar says something else about a domain than wsctl. */
  Domain: {},
  /** The bank waits for an answer about a payment. */
  Dispute: { reason: Schema.String },
  /** A customer wants to have money on a bank account. */
  Payout: { source: PayoutSource, amount: Money },
  /** A customer has written about a quote, and nobody has answered. */
  Quote: { wish: Schema.NullOr(Schema.Literals(["Change", "Again"])) },
  Todo: { title: Schema.String },
  /** A job was given up. */
  Failure: { task: Task, subject: Schema.String, trouble: Trouble },
});
export type Waiting = typeof Waiting.Type;

export const QueueEntry = Schema.Struct({
  /** What waits has the ID of the ticket, the request or whatever it is, and several invoices that of the first of them. */
  id: RecordId,
  what: Waiting,
  /** The record that it is about. Missing if it is about several or none, or about one that is gone or not for the one who asks. */
  record: Schema.NullOr(Hit),
  /** Who looks after it, if somebody does. */
  assignee: Schema.NullOr(Colleague),
  due: Schema.NullOr(Due),
  /** Since when it waits. */
  since: Schema.DateTimeUtc,
});
export type QueueEntry = typeof QueueEntry.Type;

/** What someone must be allowed to see so that a kind waits for them. */
export const needsOfWaiting: Readonly<Record<QueueKind, Permission | "any">> = {
  Ticket: "support",
  Order: "orders",
  Service: "services",
  Cancellation: "services",
  Invoice: "billing",
  Domain: "services",
  Dispute: "billing.disputes",
  Payout: "billing",
  Quote: "billing",
  Todo: "any",
  Failure: "logs",
};

/** What someone must be allowed to do to say who does something that waits, and until when. It is what doing it takes. */
export const needsOfHanding: typeof needsOfWaiting = {
  Ticket: "support.change",
  Order: "orders.change",
  Service: "services.change",
  Cancellation: "services.change",
  Invoice: "billing.change",
  Domain: "services.change",
  Dispute: "billing.disputes.answer",
  Payout: "billing.change",
  Quote: "billing.change",
  Todo: "any",
  Failure: "settings.change",
};

/** By when. What is late already belongs to each of them, and to `late` nothing else does. */
export const DueBy = Schema.Literals(["late", "today", "week"]);
export type DueBy = typeof DueBy.Type;

/** Up to how many days after today something is due that is asked for. */
export const reach: Readonly<Record<DueBy, number>> = { late: -1, today: 0, week: 6 };

/** What is given to the one who asks or to nobody, only what is given to nobody, or what this administrator has. */
export const WhoseWork = Schema.Union([Schema.Literals(["mine", "nobody"]), AdminId]);
export type WhoseWork = typeof WhoseWork.Type;

/** What the queue lists by itself. To-dos have a page of their own, with all that there is to say of each. */
export const ListedKind = QueueKind.pick([
  "Ticket",
  "Order",
  "Service",
  "Cancellation",
  "Invoice",
  "Domain",
  "Dispute",
  "Payout",
  "Quote",
  "Failure",
]);
export type ListedKind = typeof ListedKind.Type;

/** What is due first comes first, and of what is due at the same time what waits longest. */
export const QueueOrder = ordering({ traits: { due: "number" }, usual: { by: "due", isDescending: false } });

/** For which kind of what waits somebody is looked for who can have it. */
export const AssigneeFilter = Schema.Struct({ kind: Schema.optionalKey(QueueKind) });
export type AssigneeFilter = typeof AssigneeFilter.Type;

const narrowing = {
  /** Each of these words has to be in it, or in the name of its customer. */
  search: Schema.optionalKey(OptionalLine),
  assignee: Schema.optionalKey(WhoseWork),
  due: Schema.optionalKey(DueBy),
  /** Only what is about customers of this group. */
  groupId: Schema.optionalKey(CustomerGroupId),
};

export const QueueFilter = Schema.Struct({
  ...narrowing,
  kind: Schema.optionalKey(QueueKind),
  ...QueueOrder.fields,
});
export type QueueFilter = typeof QueueFilter.Type;

export const QueueCountsFilter = Schema.Struct(narrowing);
export type QueueCountsFilter = typeof QueueCountsFilter.Type;

/** How much of each kind waits for the one who asks. What does not wait for them is left out. */
export const QueueCounts = Schema.Array(
  Schema.Struct({
    kind: QueueKind,
    count: Schema.Int,
    /** How many entries the list of all kinds has for it. Late invoices are fewer entries there than they are. */
    entries: Schema.Int,
  }),
);
export type QueueCounts = typeof QueueCounts.Type;

/** Something that waits, by its kind and the ID of its entry. */
export const Reference = Schema.Struct({ kind: QueueKind, id: RecordId });
export type Reference = typeof Reference.Type;

/** What was left as it was, and why. */
export const QueueRefusals = Refusals(Reference);

/** Gives some things that wait to an administrator, or to nobody. */
export const Assigning = Schema.Struct({ entries: some(Reference), assigneeId: Schema.NullOr(AdminId) });
export type Assigning = typeof Assigning.Type;

/** Sets the day until which some things have to be done. Without one, each is due when it is by itself. */
export const Planning = Schema.Struct({ entries: some(Reference), dueOn: Schema.NullOr(CalendarDate) });
export type Planning = typeof Planning.Type;

/** What the staff did on a day. Without a day it is today. */
export const DoneFilter = Schema.Struct({
  search: Schema.optionalKey(OptionalLine),
  adminId: Schema.optionalKey(AdminId),
  day: Schema.optionalKey(CalendarDate),
  before: Schema.optionalKey(RecordId),
});
export type DoneFilter = typeof DoneFilter.Type;
