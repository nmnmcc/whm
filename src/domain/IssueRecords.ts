/** Outages and planned work as staff see them: with drafts, with whom a mail has reached, and with what else happened meanwhile. */
import { Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { MailState } from "./Campaigns.ts";
import { IssueUpdateId, NetworkIssueId, ServerId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { FailureEntry } from "./Logs.ts";
import { Disturbance, Measure, NetworkIssueEdit } from "./NetworkIssues.ts";
import { ServerHealth } from "./Servers.ts";
import { TicketEntry } from "./Support.ts";
import { TranslatedBody } from "./Translated.ts";
import { IssueKind, IssueStatus } from "./Vocabulary.ts";

/** Where an issue stands. Nothing is told of a draft yet. */
export const IssueStage = Schema.Literals(["current", "planned", "over", "draft"]);
export type IssueStage = typeof IssueStage.Type;

/** Which issues are asked for. */
export const NetworkIssueFilter = Schema.Struct({
  before: Schema.optionalKey(NetworkIssueId),
  stage: Schema.optionalKey(IssueStage),
  kind: Schema.optionalKey(IssueKind),
  serverId: Schema.optionalKey(ServerId),
  /** Words of the title, in any language. */
  search: Schema.optionalKey(Schema.String),
  /** The first and the last day on which it can have begun. */
  from: Schema.optionalKey(CalendarDate),
  until: Schema.optionalKey(CalendarDate),
});
export type NetworkIssueFilter = typeof NetworkIssueFilter.Type;

/** How many issues there are in each stage. */
export const IssueCounts = Schema.Record(IssueStage, Schema.Int);
export type IssueCounts = typeof IssueCounts.Type;

const known = {
  id: NetworkIssueId,
  ...NetworkIssueEdit.fields,
  /** Is missing as long as it is a draft. The last update has set it. */
  status: Schema.NullOr(IssueStatus),
  stage: IssueStage,
  /** Until it is over, that is only what is expected. */
  endsAt: Schema.NullOr(Schema.DateTimeUtc),
  /** By when more is told. */
  nextAt: Schema.NullOr(Schema.DateTimeUtc),
};

export const NetworkIssueRecord = Schema.Struct({
  ...known,
  /** The name that the server has for staff. */
  server: Schema.NullOr(Schema.String),
  /** How many were told by mail, by that of its updates which went to most of them. */
  mailed: Schema.Int,
});
export type NetworkIssueRecord = typeof NetworkIssueRecord.Type;

/** Who wrote something, unless they are not there any more. */
const author = Schema.NullOr(Schema.String);

/** What can become of a mail about an issue. All of them are ordered at once. */
export const IssueMailState = MailState.pick(["ordered", "sent", "returned", "failed"]);

/** A ticket about a service on the server, opened while something was wrong with it. */
export const IssueTicket = Schema.Struct(Struct.pick(TicketEntry.fields, ["id", "number", "subject", "status"]));
export type IssueTicket = typeof IssueTicket.Type;

/** An issue with all that was told of it, and what became of that. */
export const NetworkIssueDetail = Schema.Struct({
  ...known,
  server: Schema.NullOr(Schema.Struct({ id: ServerId, name: Schema.String, answers: ServerHealth.fields.answers })),
  /** The latest first. */
  updates: Schema.Array(
    Schema.Struct({
      id: IssueUpdateId,
      status: IssueStatus,
      body: TranslatedBody,
      postedAt: Schema.DateTimeUtc,
      author,
      /** To how many it went as a mail. */
      mailed: Schema.Int,
    }),
  ),
  summary: Schema.NullOr(
    Schema.Struct({
      body: TranslatedBody,
      measures: Schema.Array(Measure),
      publishedAt: Schema.NullOr(Schema.DateTimeUtc),
      author,
    }),
  ),
  /** What became of its mails, as far as sent mails are kept, with those that tell of planned work again or of a summary. */
  mails: Schema.Record(IssueMailState, Schema.Int),
  /** What failed on the server from its begin to its end, the latest first, for whoever may see the logs. */
  failures: Schema.Array(FailureEntry),
  /** What customers with a service on the server asked in that time, the latest first, for whoever may see the tickets. */
  tickets: Schema.Array(IssueTicket),
});
export type NetworkIssueDetail = typeof NetworkIssueDetail.Type;

/** Whom a mail about an issue would reach: one that is there, or one that is still to be written. */
export const AudienceQuery = Schema.Struct({
  kind: IssueKind,
  serverId: Schema.optionalKey(ServerId),
  /** Customers can follow a single issue, or not follow it. */
  issueId: Schema.optionalKey(NetworkIssueId),
});
export type AudienceQuery = typeof AudienceQuery.Type;

/** How many get a mail about an issue, and in which languages. */
export const IssueAudience = Schema.Struct({
  recipients: Schema.Int,
  /** The most frequent first. */
  languages: Schema.Array(Schema.Struct({ language: Language, recipients: Schema.Int })),
});
export type IssueAudience = typeof IssueAudience.Type;

/** A server with what was told of it in the last 90 days. What has no end lasts. */
export const DisturbedServer = Schema.Struct({
  id: ServerId,
  name: Schema.String,
  disturbances: Schema.Array(Disturbance),
});
export type DisturbedServer = typeof DisturbedServer.Type;
