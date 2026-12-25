/** The mails that people have sent to the departments, and what became of them. */
import { Schema } from "effect";

import { IncomingMailId, TicketId } from "./Ids.ts";
import { CustomerName } from "./Reference.ts";
import { TicketNumber } from "./Support.ts";
import { Email } from "./Text.ts";
import { IgnoredMail, MailOutcome, RefusedMail } from "./Vocabulary.ts";

/** Why nobody gets to read a mail. */
export const UnfiledMail = Schema.Literals([...IgnoredMail.literals, ...RefusedMail.literals]);
export type UnfiledMail = typeof UnfiledMail.Type;

export const IncomingEntry = Schema.Struct({
  id: IncomingMailId,
  /** Is missing if the mail does not say who sent it. */
  sender: Schema.NullOr(Email),
  senderName: Schema.String,
  /** Where it was delivered to, as far as it says. */
  recipient: Schema.NullOr(Email),
  subject: Schema.String,
  outcome: MailOutcome,
  reason: Schema.NullOr(UnfiledMail),
  /** Whose ticket it is in, or would have been. */
  customer: Schema.NullOr(CustomerName),
  /** Where it is, or would have been. */
  ticket: Schema.NullOr(Schema.Struct({ id: TicketId, number: TicketNumber })),
  createdAt: Schema.DateTimeUtc,
});
export type IncomingEntry = typeof IncomingEntry.Type;

export const IncomingView = Schema.Struct({
  ...IncomingEntry.fields,
  /** Its whole text, with what is left out in a ticket. */
  message: Schema.String,
  /** The words or the address that were looked for, if they were in it. */
  filter: Schema.NullOr(Schema.String),
});
export type IncomingView = typeof IncomingView.Type;
