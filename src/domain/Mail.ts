/** What people see of the mails that were sent. */
import { Schema } from "effect";

import { CustomerId, EmailLogId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { MessageName } from "./Message.ts";
import { Email } from "./Text.ts";

/** A mail in the list of those that went to an account. */
export const MailEntry = Schema.Struct({
  id: EmailLogId,
  recipient: Email,
  subject: Schema.String,
  createdAt: Schema.DateTimeUtc,
});
export type MailEntry = typeof MailEntry.Type;

const content = {
  language: Language,
  /** Without what is secret in it, such as a password. */
  body: Schema.String,
};

export const MailView = Schema.Struct({ ...MailEntry.fields, ...content });
export type MailView = typeof MailView.Type;

/** A mail in the log of the staff, which also has those that could not be sent. */
export const StaffMailEntry = Schema.Struct({
  ...MailEntry.fields,
  customerId: Schema.NullOr(CustomerId),
  message: MessageName,
  sentAt: Schema.NullOr(Schema.DateTimeUtc),
  /** Why it is not sent. Without a reason the operator had stopped all mails. */
  error: Schema.NullOr(Schema.String),
});
export type StaffMailEntry = typeof StaffMailEntry.Type;

export const StaffMailView = Schema.Struct({ ...StaffMailEntry.fields, ...content });
export type StaffMailView = typeof StaffMailView.Type;
