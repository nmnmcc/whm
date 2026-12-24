/** A mail to many customers that is prepared, sent in portions, and can be stopped. */
import { Schema } from "effect";

import { CustomerConditions } from "./Conditions.ts";
import { CampaignId, CustomerId, EmailLogId } from "./Ids.ts";
import { TranslatedDraft } from "./Message.ts";
import { CustomerName } from "./Reference.ts";
import { Line } from "./Text.ts";
import { Halt } from "./Trouble.ts";

/** Whom it is for is settled when it begins. Until then it can be changed. */
export const CampaignStatus = Schema.Literals(["draft", "scheduled", "sending", "paused", "sent", "cancelled"]);
export type CampaignStatus = typeof CampaignStatus.Type;

export const CampaignInput = Schema.Struct({
  /** For the staff alone. */
  name: Line,
  conditions: CustomerConditions,
  draft: TranslatedDraft,
  /** News and offers, which only those get who want them. */
  isMarketing: Schema.Boolean,
  /** How many customers get it at once, and how many minutes pass until the next do. */
  portion: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10_000 })),
  minutes: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1440 })),
  /**
   * It pauses before the next portion if so many percent of its mails did not arrive, or never by itself. Mail servers
   * think less of a sender whose mails often reach nobody.
   */
  failureLimit: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
});
export type CampaignInput = typeof CampaignInput.Type;

/** When a campaign begins. Without a time, or with one that has passed, it begins at once. */
export const CampaignStart = Schema.Struct({ at: Schema.NullOr(Schema.DateTimeUtc) });

/** What becomes of a campaign by hand, besides its beginning. */
export const CampaignStep = Schema.Literals(["withdraw", "pause", "resume", "cancel", "retry"]);
export type CampaignStep = typeof CampaignStep.Type;

/** The states in which each step can be taken. */
export const stepsFrom: Readonly<Record<CampaignStep, ReadonlyArray<CampaignStatus>>> = {
  withdraw: ["scheduled"],
  pause: ["sending"],
  resume: ["paused"],
  cancel: ["sending", "paused"],
  retry: ["paused", "sent", "cancelled"],
};

/** Those of which nothing is on its way. */
export const restingStatus = CampaignStatus.pick(["draft", "sent", "cancelled"]);

/** What became of the mail to a customer. */
export const ReceiptState = Schema.Literals([
  "waiting",
  /** It is handed to the mail server, or will be in a moment. */
  "ordered",
  "sent",
  /** A mail server has given it back, so that nobody has it. */
  "returned",
  "failed",
  /** They have closed their account or do not want news any more since it began. */
  "skipped",
]);
export type ReceiptState = typeof ReceiptState.Type;

/** The same of a mail that everybody gets for whom it is. */
export const MailState = ReceiptState.pick(["waiting", "ordered", "sent", "returned", "failed"]);
export type MailState = typeof MailState.Type;

export const CampaignProgress = Schema.Record(ReceiptState, Schema.Int);
export type CampaignProgress = typeof CampaignProgress.Type;

export const CampaignEntry = Schema.Struct({
  id: CampaignId,
  name: Schema.String,
  status: CampaignStatus,
  startsAt: Schema.NullOr(Schema.DateTimeUtc),
  endedAt: Schema.NullOr(Schema.DateTimeUtc),
  /** How many customers it is for, once it has begun. */
  recipients: Schema.Int,
  /** What stopped it, if wsctl did and it has not gone on since. */
  halt: Schema.NullOr(Halt),
});
export type CampaignEntry = typeof CampaignEntry.Type;

export const CampaignView = Schema.Struct({
  ...CampaignInput.fields,
  ...CampaignEntry.fields,
  progress: CampaignProgress,
});
export type CampaignView = typeof CampaignView.Type;

/** A customer whom a campaign is for, and what became of it. */
export const Receipt = Schema.Struct({
  id: CustomerId,
  customer: CustomerName,
  state: ReceiptState,
  /** What the mail server said, and the mail in the log. */
  error: Schema.NullOr(Schema.String),
  mailId: Schema.NullOr(EmailLogId),
});
export type Receipt = typeof Receipt.Type;

/** Whom conditions mean now. */
export const Reach = Schema.Struct({ conditions: CustomerConditions, isMarketing: Schema.Boolean });
