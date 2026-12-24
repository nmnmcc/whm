/** What happened, for the staff: who did what, what other systems were asked, and which work was given up. */
import { Schema, String, Struct } from "effect";

import { Activity } from "./Activity.ts";
import { EventArea, EventName } from "./Hooks.ts";
import { ActivityId, AdminId, CustomerId, FailureId, MistakeId, ModuleLogId, ServerId, UserId } from "./Ids.ts";
import { Task } from "./Job.ts";
import { StaffMailEntry } from "./Mail.ts";
import { LogFilter, Matter, RecordId } from "./Matter.ts";
import { Network } from "./Network.ts";
import { CustomerName, UserName } from "./Reference.ts";
import { some } from "./Several.ts";
import { Line, OptionalLine } from "./Text.ts";
import { Trouble } from "./Trouble.ts";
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
  ...LogFilter.fields,
  /** Each of these words has to be in the entry, such as the number of an invoice or part of a name. */
  search: Schema.optionalKey(OptionalLine),
  /** Only what belongs to a part of wsctl, or only what is of one kind. */
  area: Schema.optionalKey(EventArea),
  event: Schema.optionalKey(EventName),
  /** Only what was done from this address, or from one in this network. */
  network: Schema.optionalKey(Network),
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
  /** The records that it was about. */
  matters: Schema.Array(Matter),
  customerId: Schema.NullOr(CustomerId),
  module: Schema.String,
  action: Schema.String,
  request: Schema.String,
  response: Schema.String,
  failed: Schema.Boolean,
  /** How long the answer took, in milliseconds. What another system tells by itself took none. */
  took: Schema.NullOr(Schema.Int),
  createdAt: Schema.DateTimeUtc,
});
export type ModuleLogEntry = typeof ModuleLogEntry.Type;

export const ModuleLogFilter = Schema.Struct({
  ...LogFilter.fields,
  /** Part of what was done, asked or answered, such as a domain name. */
  search: Schema.optionalKey(OptionalLine),
  module: Schema.optionalKey(Line),
  /** Without this, calls that succeeded are listed too. */
  only: Schema.optionalKey(Schema.Literal("failed")),
  before: Schema.optionalKey(ModuleLogId),
});
export type ModuleLogFilter = typeof ModuleLogFilter.Type;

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

export const FailureFilter = Schema.Struct({
  ...LogFilter.fields,
  /** Part of the name of what it was about. */
  search: Schema.optionalKey(OptionalLine),
  /** Only what this server was to do, or was to be asked. */
  serverId: Schema.optionalKey(ServerId),
  before: Schema.optionalKey(FailureId),
});
export type FailureFilter = typeof FailureFilter.Type;

/** What is done again of all that was given up. */
export const RetryInput = Schema.Struct({
  /** Without them, all of it. What somebody has settled in the meantime is left out. */
  ids: Schema.optionalKey(some(FailureId)),
});
export type RetryInput = typeof RetryInput.Type;

/** Something at which wsctl itself has failed. Why, stands in the log of the program alone. */
export const MistakeEntry = Schema.Struct({
  id: MistakeId,
  /** The trace of the request. It begins with the code that whoever asked was told. */
  trace: Schema.String,
  method: Schema.String,
  /** The address that was asked for, without what names a record or is secret. */
  path: Schema.String,
  createdAt: Schema.DateTimeUtc,
});
export type MistakeEntry = typeof MistakeEntry.Type;

/** What people are told of a trace, as it is short enough to be read out. */
export const codeOf = (trace: string): string => String.slice(0, 8)(trace);

export const MistakeFilter = Schema.Struct({
  /** A code, or a whole trace. */
  search: Schema.optionalKey(OptionalLine),
  before: Schema.optionalKey(MistakeId),
});
export type MistakeFilter = typeof MistakeFilter.Type;

/** An entry of any log, so that one can read in one list what happened to a record. */
export const TimelineEntry = Schema.TaggedUnion({
  /** Somebody did something, or wsctl did. */
  Activity: ActivityEntry.fields,
  /** Another system was asked. */
  Call: ModuleLogEntry.fields,
  Mail: StaffMailEntry.fields,
  /** A job was given up, and nobody has decided about it yet. */
  Failure: FailureEntry.fields,
});
export type TimelineEntry = typeof TimelineEntry.Type;

export const TimelineKind = Schema.Literals(Struct.keys(TimelineEntry.cases));
export type TimelineKind = typeof TimelineKind.Type;

export const TimelineFilter = Schema.Struct({
  ...LogFilter.fields,
  search: Schema.optionalKey(OptionalLine),
  kind: Schema.optionalKey(TimelineKind),
  /** The ID of the last entry that one has, whichever log it is from. */
  before: Schema.optionalKey(RecordId),
});
export type TimelineFilter = typeof TimelineFilter.Type;

/** What happened to one record. */
export const HistoryFilter = Schema.Struct({
  /** With `deeds` it leaves out what other systems were asked, as what was done says that in fewer words. */
  only: Schema.optionalKey(Schema.Literal("deeds")),
  before: Schema.optionalKey(RecordId),
});
export type HistoryFilter = typeof HistoryFilter.Type;
