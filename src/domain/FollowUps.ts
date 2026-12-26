/** Mails that go out by themselves some days before or after something, once for each time that it happens. */
import { Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { ReceiptState } from "./Campaigns.ts";
import { CustomerConditions, ServiceConditions } from "./Conditions.ts";
import { EmailLogId, FollowUpId, MailId } from "./Ids.ts";
import { type Topic, TranslatedDraft } from "./Message.ts";
import { TicketAnswer } from "./Receipts.ts";
import { CustomerName, ServiceName } from "./Reference.ts";
import { Line } from "./Text.ts";

const days = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3650 }));

/** The day on which a mail goes out, and for which services. */
export const Moment = Schema.TaggedUnion({
  /** Days after someone has become a customer. */
  Registered: { days },
  /** Days after an order that was accepted. */
  Ordered: { days, of: ServiceConditions },
  /** Days before the next period of a running service begins. */
  Renewal: { days, of: ServiceConditions },
  /** Days after a service has ended. */
  Ended: { days, of: ServiceConditions },
});
export type Moment = typeof Moment.Type;

/** What a mail at such a moment is about, and so what its text can name. An order can have many services. */
export const topics: Readonly<Record<Moment["_tag"], Topic>> = {
  Registered: "Customer",
  Ordered: "Customer",
  Renewal: "Service",
  Ended: "Service",
};

/** When it goes out, and to whom. */
export const FollowUpConditions = Schema.Struct({ moment: Moment, customers: CustomerConditions });

export const FollowUpInput = Schema.Struct({
  /** For the staff alone. */
  name: Line,
  /** What has come while it is off is not made up for. */
  enabled: Schema.Boolean,
  conditions: FollowUpConditions,
  draft: TranslatedDraft,
  /** News and offers, which only those get who want them. */
  isMarketing: Schema.Boolean,
});
export type FollowUpInput = typeof FollowUpInput.Type;

export const FollowUpEntry = Schema.Struct({
  id: FollowUpId,
  name: Schema.String,
  enabled: Schema.Boolean,
  moment: Moment,
  /** Which customers get it at that moment. */
  conditions: CustomerConditions,
  /** How often it was sent, and when for the last time. */
  sent: Schema.Int,
  lastSentAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type FollowUpEntry = typeof FollowUpEntry.Type;

/** So many days ahead it is told who will get a mail. */
export const daysAhead = 60;

/** Whom to look ahead for: a mail as it stands in a form, and the one that it changes unless it is new. */
export const Outlook = Schema.Struct({
  ...Struct.pick(FollowUpInput.fields, ["conditions", "isMarketing"]),
  id: Schema.NullOr(FollowUpId),
});
export type Outlook = typeof Outlook.Type;

/** A mail that is still to go out, as far as it can be said from what is known today. */
export const PlannedMail = Schema.Struct({
  /** What it goes out for: a customer, an order, a service, or a service on the day of a renewal. */
  event: Line,
  on: CalendarDate,
  customer: CustomerName,
  /** The service that it is about, if it is about one. */
  service: Schema.NullOr(ServiceName),
});
export type PlannedMail = typeof PlannedMail.Type;

/** The next mails, and how many there are in all of the days ahead. */
export const FollowUpPlan = Schema.Struct({ mails: Schema.Array(PlannedMail), number: Schema.Int });
export type FollowUpPlan = typeof FollowUpPlan.Type;

/** What became of a mail whose turn has come. */
export const FollowUpState = ReceiptState.pick(["ordered", "sent", "returned", "failed", "skipped"]);
export type FollowUpState = typeof FollowUpState.Type;

/** Why somebody got no mail: staff have left them out, or they had had all the news that they wanted. */
export const PassedOver = Schema.Literals(["staff", "news"]);
export type PassedOver = typeof PassedOver.Type;

/** A mail that somebody got, or did not get, for one event. */
export const FollowUpMail = Schema.Struct({
  id: MailId,
  customer: CustomerName,
  /** The day on which it was to go out. */
  on: CalendarDate,
  state: FollowUpState,
  passedOver: Schema.NullOr(PassedOver),
  /** The service that it is about, if it is about one that is still there. */
  service: Schema.NullOr(ServiceName),
  /** What the mail server said, and the mail in the log. */
  error: Schema.NullOr(Schema.String),
  mailId: Schema.NullOr(EmailLogId),
  answer: Schema.NullOr(TicketAnswer),
});
export type FollowUpMail = typeof FollowUpMail.Type;

/** Only the mails of which something is true. */
export const FollowUpMailFilter = Schema.Struct({
  before: Schema.optionalKey(MailId),
  state: Schema.optionalKey(FollowUpState),
  only: Schema.optionalKey(Schema.Literal("answered")),
});
export type FollowUpMailFilter = typeof FollowUpMailFilter.Type;

export const FollowUpView = Schema.Struct({
  ...FollowUpInput.fields,
  id: FollowUpId,
  /** Since when it is on. What was before is not made up for. */
  since: CalendarDate,
  /** What became of the mails so far, and how many of them were answered. */
  progress: Schema.Record(FollowUpState, Schema.Int),
  answered: Schema.Int,
});
export type FollowUpView = typeof FollowUpView.Type;
