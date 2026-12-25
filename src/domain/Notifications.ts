/**
 * Who is told of which event: the hooks, and the administrators by mail. Hooks wait for single events. Administrators
 * have mails about topics, and a topic is told here by the events that it covers, so that one table can show both.
 */
import { Array, type Option, Schema } from "effect";

import { EventName } from "./Hooks.ts";
import { AdminId, HookId } from "./Ids.ts";
import { NoticeWay, NoticeWays, StaffNotice } from "./Vocabulary.ts";

/** The events that each topic covers. A topic has at least one, or nobody could choose it among the events. */
export const eventsOfNotice: Readonly<Record<StaffNotice, Array.NonEmptyReadonlyArray<EventName>>> = {
  tickets: ["TicketOpened", "TicketReplied"],
  orders: [
    "OrderPlaced",
    "QuoteAccepted",
    "QuoteDeclined",
    "QuoteMessaged",
    "QuoteChangeRequested",
    "QuoteRenewalRequested",
  ],
  cancellations: ["CancellationRequested"],
  customers: ["ProfileChanged"],
  failures: ["JobFailed", "RefundFailed"],
  mails: ["MailReturned"],
  servers: ["ServerSilent", "ServerAnswering"],
  todos: ["TodoAdded"],
  summary: ["DailyWorkDone"],
  security: ["VisitorBlocked"],
  domains: ["DomainsDiffer"],
  disputes: ["DisputeOpened", "DisputeChanged"],
  einvoices: ["DeliveryChanged"],
};

/** The topic that covers an event, if one does. */
export const noticeOfEvent = (event: EventName): Option.Option<StaffNotice> =>
  Array.findFirst(StaffNotice.literals, (notice) => Array.contains(eventsOfNotice[notice], event));

/** What somebody should hear of nearly everywhere. Every topic is among them. */
export const usualEvents: ReadonlyArray<EventName> = [
  "OrderPlaced",
  "QuoteAccepted",
  "PaymentReceived",
  "ChargeFailed",
  "RefundFailed",
  "DisputeOpened",
  "DeliveryChanged",
  "CancellationRequested",
  "DomainsDiffer",
  "TicketOpened",
  "TicketReplied",
  "TicketJudged",
  "AccountCreated",
  "ProfileChanged",
  "MailReturned",
  "ServerSilent",
  "JobFailed",
  "VisitorBlocked",
  "TodoAdded",
  "DailyWorkDone",
];

/** For so many days before now it is counted how often events happen. */
export const countedDays = 30;

/** An administrator, and what they have mails about. */
export const NotifiedColleague = Schema.Struct({
  id: AdminId,
  name: Schema.String,
  notices: NoticeWays,
  /** The topics that their role lets them see. About others they have no mails, whatever they want. */
  seen: Schema.Array(StaffNotice),
  /** Whether whoever asks may change it: it is their own, or they may manage the other. */
  mayChange: Schema.Boolean,
});
export type NotifiedColleague = typeof NotifiedColleague.Type;

/** What there is to know of events beside the hooks that wait for them. */
export const Notifications = Schema.Struct({
  /** How often each event has happened within the last 30 days. One that is not named has not. */
  counts: Schema.Array(Schema.Struct({ event: EventName, count: Schema.Int })),
  /** Whoever asks, and the others if they may see who works here. */
  colleagues: Schema.Array(NotifiedColleague),
});
export type Notifications = typeof Notifications.Type;

/** One change of who is told of what. */
export const Turn = Schema.TaggedUnion({
  /** Whether a hook tells of an event from now on. */
  Hook: { id: HookId, event: EventName, isTold: Schema.Boolean },
  /** How an administrator has mails about a topic from now on: `now`, `digest`, or `null` for none. */
  Colleague: { id: AdminId, notice: StaffNotice, way: Schema.NullOr(NoticeWay) },
});
export type Turn = typeof Turn.Type;

/** Changes that take effect together. Whatever they do not name stays as it is. */
export const NotificationChanges = Schema.Struct({
  turns: Schema.Array(Turn).check(Schema.isMaxLength(5000)),
});
export type NotificationChanges = typeof NotificationChanges.Type;
