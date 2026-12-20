/** What happened, for the staff: who did what, what other systems were asked, and which work was given up. */
import { Schema } from "effect";

import { Activity } from "./Activity.ts";
import {
  ActivityId,
  AdminId,
  CustomerId,
  DomainId,
  FailureId,
  InvoiceId,
  MailAccountId,
  ModuleLogId,
  ServiceId,
  UserId,
} from "./Ids.ts";
import { Task, Trouble } from "./Job.ts";
import { CustomerName, UserName } from "./Reference.ts";
import { Line, OptionalLine } from "./Text.ts";
import { ActorKind } from "./Vocabulary.ts";

export const ActivityEntry = Schema.Struct({
  id: ActivityId,
  actor: ActorKind,
  /** The administrator or the person who acted. */
  name: Schema.NullOr(Schema.String),
  /** What the API key is called with which a program acted for them. */
  program: Schema.NullOr(Schema.String),
  /** Whose account it was about. */
  customer: Schema.NullOr(CustomerName),
  /** Whom it was about, if it was how someone signs in. */
  person: Schema.NullOr(UserName),
  activity: Activity,
  ip: Schema.String,
  createdAt: Schema.DateTimeUtc,
});
export type ActivityEntry = typeof ActivityEntry.Type;

export const ActivityFilter = Schema.Struct({
  customerId: Schema.optionalKey(CustomerId),
  actor: Schema.optionalKey(ActorKind),
  /** Only what this administrator did. */
  adminId: Schema.optionalKey(AdminId),
  /** Only what programs did with the key of this name. */
  program: Schema.optionalKey(Line),
  /** Only what is about how this person signs in. */
  userId: Schema.optionalKey(UserId),
  before: Schema.optionalKey(ActivityId),
});
export type ActivityFilter = typeof ActivityFilter.Type;

/** What a panel, a registrar or a processor was asked, and what it answered, without secrets. */
export const ModuleLogEntry = Schema.Struct({
  id: ModuleLogId,
  module: Schema.String,
  action: Schema.String,
  request: Schema.String,
  response: Schema.String,
  failed: Schema.Boolean,
  createdAt: Schema.DateTimeUtc,
});
export type ModuleLogEntry = typeof ModuleLogEntry.Type;

export const ModuleLogFilter = Schema.Struct({
  /** Part of what was done, asked or answered, such as a domain name. */
  search: Schema.optionalKey(OptionalLine),
  module: Schema.optionalKey(Line),
  /** Without this, calls that succeeded are listed too. */
  only: Schema.optionalKey(Schema.Literal("failed")),
  before: Schema.optionalKey(ModuleLogId),
});
export type ModuleLogFilter = typeof ModuleLogFilter.Type;

/** The record that a job is about. */
export const Matter = Schema.TaggedUnion({
  Service: { id: ServiceId },
  Domain: { id: DomainId },
  Invoice: { id: InvoiceId },
  Customer: { id: CustomerId },
  MailAccount: { id: MailAccountId },
});
export type Matter = typeof Matter.Type;

/** A job that was given up. */
export const FailureEntry = Schema.Struct({
  id: FailureId,
  task: Task,
  /** The name of a service or domain, or the number of an invoice. */
  subject: Schema.String,
  matter: Schema.NullOr(Matter),
  trouble: Trouble,
  createdAt: Schema.DateTimeUtc,
});
export type FailureEntry = typeof FailureEntry.Type;

export const FailureFilter = Schema.Struct({ before: Schema.optionalKey(FailureId) });
export type FailureFilter = typeof FailureFilter.Type;
