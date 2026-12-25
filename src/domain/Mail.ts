/** What people see of the mails that were sent. */
import { Schema } from "effect";

import { Year } from "./CalendarDate.ts";
import { CustomerId, EmailLogId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { LogFilter } from "./Matter.ts";
import { MessageName } from "./Message.ts";
import { OwnMatter } from "./OwnMatter.ts";
import { Email, OptionalLine } from "./Text.ts";
import { OwnMailKind } from "./Vocabulary.ts";

const entry = { id: EmailLogId, subject: Schema.String, createdAt: Schema.DateTimeUtc };

/**
 * A mail in the list of those that somebody finds in an account. One to people of the account stands there once, whoever
 * of them got it. One about how somebody signs in is there for that person only.
 */
export const MailEntry = Schema.Struct({
  ...entry,
  recipients: Schema.Array(Email),
  kind: OwnMailKind,
  /** The thing that it is about, if it is about one that the account has and that whoever reads may see. */
  about: Schema.NullOr(OwnMatter),
});
export type MailEntry = typeof MailEntry.Type;

export const MailFilter = Schema.Struct({
  /** Part of a subject or of an address. */
  search: Schema.optionalKey(OptionalLine),
  kind: Schema.optionalKey(OwnMailKind),
  year: Schema.optionalKey(Year),
  recipient: Schema.optionalKey(Email),
  before: Schema.optionalKey(EmailLogId),
});
export type MailFilter = typeof MailFilter.Type;

/** What there is to choose from among the mails of an account. */
export const MailSummary = Schema.Struct({
  kinds: Schema.Array(Schema.Struct({ kind: OwnMailKind, mails: Schema.Int })),
  /** The years in which mails were sent, the latest first. */
  years: Schema.Array(Year),
  recipients: Schema.Array(Email),
  /** How many files the account has that its people see. */
  files: Schema.Int,
});
export type MailSummary = typeof MailSummary.Type;

const content = {
  language: Language,
  /** Without what is secret in it, such as a password. */
  body: Schema.String,
};

export const MailView = Schema.Struct({
  ...MailEntry.fields,
  ...content,
  /** Whether it can be sent again. One that lets its reader in, or that is about how they sign in, cannot. */
  isRepeatable: Schema.Boolean,
});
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
