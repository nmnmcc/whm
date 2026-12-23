/** What people see of the mails that were sent. */
import { Schema } from "effect";

import { CustomerId, EmailLogId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { LogFilter } from "./Matter.ts";
import { MessageName } from "./Message.ts";
import { Email, OptionalLine } from "./Text.ts";
import { AccountMailKind, MailKind } from "./Vocabulary.ts";

const entry = { id: EmailLogId, subject: Schema.String, createdAt: Schema.DateTimeUtc };

/** A mail in the list of those that went to an account. It stands there once, whoever of the account got it. */
export const MailEntry = Schema.Struct({
  ...entry,
  recipients: Schema.Array(Email),
  kind: MailKind,
});
export type MailEntry = typeof MailEntry.Type;

export const MailFilter = Schema.Struct({
  /** Part of a subject or of an address. */
  search: Schema.optionalKey(OptionalLine),
  kind: Schema.optionalKey(AccountMailKind),
  before: Schema.optionalKey(EmailLogId),
});
export type MailFilter = typeof MailFilter.Type;

const content = {
  language: Language,
  /** Without what is secret in it, such as a password. */
  body: Schema.String,
};

export const MailView = Schema.Struct({ ...MailEntry.fields, ...content });
export type MailView = typeof MailView.Type;

/** A mail to one of its readers in the log of the staff, which also has those that could not be sent. */
export const StaffMailEntry = Schema.Struct({
  ...entry,
  recipient: Email,
  customerId: Schema.NullOr(CustomerId),
  message: MessageName,
  sentAt: Schema.NullOr(Schema.DateTimeUtc),
  /** Why it is not sent. Without a reason the operator had stopped all mails. */
  error: Schema.NullOr(Schema.String),
  /** Why a mail server gave it back after it had been sent, so that nobody has it. */
  returned: Schema.NullOr(Schema.String),
});
export type StaffMailEntry = typeof StaffMailEntry.Type;

/** Whether a mail has left, and has not come back. One is withheld while the operator has stopped all mails. */
export const MailState = Schema.Literals(["sent", "returned", "failed", "withheld"]);
export type MailState = typeof MailState.Type;

export const mailStateOf = ({
  error,
  returned,
  sentAt,
}: Pick<StaffMailEntry, "error" | "returned" | "sentAt">): MailState =>
  returned !== null ? "returned" : sentAt !== null ? "sent" : error !== null ? "failed" : "withheld";

export const StaffMailFilter = Schema.Struct({
  ...LogFilter.fields,
  /** Part of a subject or of an address. */
  search: Schema.optionalKey(OptionalLine),
  state: Schema.optionalKey(MailState),
  before: Schema.optionalKey(EmailLogId),
});
export type StaffMailFilter = typeof StaffMailFilter.Type;

export const StaffMailView = Schema.Struct({ ...StaffMailEntry.fields, ...content });
export type StaffMailView = typeof StaffMailView.Type;
