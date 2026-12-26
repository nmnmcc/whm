/** What became of a mail to many at each of its readers. */
import { Schema } from "effect";

import { Reaction, ReceiptState } from "./Campaigns.ts";
import { CustomerId, EmailLogId, TicketId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { CustomerName } from "./Reference.ts";
import { TicketNumber } from "./Support.ts";

/** The ticket in which somebody has answered a mail to many, and when. */
export const TicketAnswer = Schema.Struct({
  id: TicketId,
  number: TicketNumber,
  at: Schema.DateTimeUtc,
});
export type TicketAnswer = typeof TicketAnswer.Type;

/** So many days after news it counts as a consequence that somebody wants none any more. */
export const endsWithin = 14;

/** A customer whom a campaign is for, and what became of it. */
export const Receipt = Schema.Struct({
  id: CustomerId,
  customer: CustomerName,
  state: ReceiptState,
  /** The language that they read. */
  language: Language,
  /** The portion with which the mail went out, and when. */
  portion: Schema.NullOr(Schema.Int),
  at: Schema.NullOr(Schema.DateTimeUtc),
  /** What the mail server said, and the mail in the log. */
  error: Schema.NullOr(Schema.String),
  mailId: Schema.NullOr(EmailLogId),
  answer: Schema.NullOr(TicketAnswer),
  /** When they have ended the news, if that was soon after these. */
  endedNewsAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type Receipt = typeof Receipt.Type;

/** Only those of whom something is true. */
export const ReceiptFilter = Schema.Struct({
  before: Schema.optionalKey(CustomerId),
  state: Schema.optionalKey(ReceiptState),
  only: Schema.optionalKey(Reaction),
});
export type ReceiptFilter = typeof ReceiptFilter.Type;
