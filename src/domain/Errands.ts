/**
 * Errands of staff in the accounts of customers: somebody looks for a while at what the owner or a member sees, or does
 * something there for them. The customer reads later who that was, when, why, and what they changed.
 */
import { Schema, SchemaIssue } from "effect";

import { HistoryEntry } from "./History.ts";
import { ActivityId, ContactId, ErrandId } from "./Ids.ts";
import { TicketNumber } from "./Support.ts";
import { OptionalLine } from "./Text.ts";

/** What staff ask for to get into the account of a customer. */
export const ErrandRequest = Schema.Struct({
  /** The member as whom they see it, with what that one may do there. Without one it is the owner. */
  as: Schema.NullOr(ContactId),
  /** Whether they may change something, and do not only look. Why they do has to be said then. */
  mayChange: Schema.Boolean,
  /** For how many minutes, from 5 to 480. */
  minutes: Schema.Int.check(Schema.isBetween({ minimum: 5, maximum: 480 })),
  /** Why, in some words or by the number of a ticket. The customer reads it. */
  reason: OptionalLine,
}).check(
  Schema.makeFilter(
    ({ mayChange, reason }) =>
      !mayChange || reason !== "" || { path: ["reason"], issue: new SchemaIssue.MissingKey(undefined) },
    { expected: "a reason to change something", problem: { _tag: "Missing" } },
  ),
);
export type ErrandRequest = typeof ErrandRequest.Type;

/** An errand as the customer reads of it. */
export const OwnErrand = Schema.Struct({
  id: ErrandId,
  staff: Schema.String,
  mayChange: Schema.Boolean,
  reason: Schema.String,
  /** The ticket of the account that the reason names. */
  ticket: Schema.NullOr(TicketNumber),
  createdAt: Schema.DateTimeUtc,
  /** When they were there last. */
  seenAt: Schema.DateTimeUtc,
  /** What they changed, as far as whoever asks may see it. */
  changes: Schema.Array(Schema.Struct({ id: ActivityId, activity: HistoryEntry.fields.activity })),
  /** How many other changes there were. */
  others: Schema.Int,
});
export type OwnErrand = typeof OwnErrand.Type;

/** Which part of the errands: the first, or what comes after one. */
export const OwnErrands = Schema.Struct({ before: Schema.optionalKey(ErrandId) });
export type OwnErrands = typeof OwnErrands.Type;
