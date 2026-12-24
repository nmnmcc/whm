/** Who has a ticket open, and what they have begun to write there. */
import { Array, Duration, Schema, String } from "effect";

import { Rule } from "./Errors.ts";
import { AdminId, TicketId } from "./Ids.ts";
import { Notes } from "./Text.ts";
import { TicketStatusId } from "./TicketStatus.ts";

/** How long someone counts as being there, or as writing, after they were last heard of. */
export const presence = Duration.minutes(2);

/** What someone has begun to write in a ticket and not sent yet. */
export const DraftInput = Schema.Struct({
  message: Notes,
  /** Whether it is to be a note that only staff see. */
  internal: Schema.Boolean,
  /** The note that goes to colleagues along with an answer. */
  note: Notes,
});
export type DraftInput = typeof DraftInput.Type;

const joined = (...texts: ReadonlyArray<string>) => Array.join(Array.filter(texts, String.isNonEmpty), "\n\n");

/** One draft above another. What was meant for staff alone never becomes a part of an answer in this way. */
export const above = (first: DraftInput, second: DraftInput): DraftInput => ({
  message: joined(first.message, second.message),
  internal: first.internal || second.internal,
  note: joined(first.note, second.note),
});

/** Nothing written. */
export const blankDraft: DraftInput = { message: "", internal: false, note: "" };

/** How long an answer waits before it is sent, so that whoever has written it can take it back. */
export const sendsAfter = Duration.seconds(30);

/** An answer that is on its way. */
export const Sending = Schema.Struct({
  ...DraftInput.fields,
  files: Schema.Int,
  sendsAt: Schema.DateTimeUtc,
  /** The status that the ticket gets with it, or null if it keeps the one that it has. */
  status: Schema.NullOr(TicketStatusId),
  /** Who takes care of the ticket from then on. */
  assigneeId: Schema.NullOr(AdminId),
});
export type Sending = typeof Sending.Type;

/** Why an answer that waited was not sent. */
export const Unsent = Schema.Struct({
  rule: Rule,
  /** When it was to be sent. What others have written since then is what its writer has not read. */
  since: Schema.DateTimeUtc,
});
export type Unsent = typeof Unsent.Type;

export const DraftView = Schema.Struct({
  ...DraftInput.fields,
  changedAt: Schema.DateTimeUtc,
  /** If it was sent already and came back. */
  unsent: Schema.NullOr(Unsent),
});
export type DraftView = typeof DraftView.Type;

/** What was begun in a ticket, by the one who asks and by their colleagues. */
export const Drafts = Schema.Struct({
  own: Schema.NullOr(DraftView),
  /** What the one who asks has sent and can still take back. */
  sending: Schema.NullOr(Sending),
  others: Schema.Array(Schema.Struct({ ...DraftView.fields, id: AdminId, name: Schema.String })),
});
export type Drafts = typeof Drafts.Type;

/** A colleague who has the ticket open. */
export const Present = Schema.Struct({
  id: AdminId,
  name: Schema.String,
  since: Schema.DateTimeUtc,
  /** What they are writing, unless they have stopped for a while. */
  writes: Schema.NullOr(Schema.Struct({ internal: Schema.Boolean, since: Schema.DateTimeUtc })),
});
export type Present = typeof Present.Type;

/** The colleagues who have tickets open, for a list of tickets. */
export const PresentInTicket = Schema.Struct({ ticketId: TicketId, present: Schema.Array(Present) });
export type PresentInTicket = typeof PresentInTicket.Type;

/** Whose draft someone goes on with. */
export const DraftOwner = Schema.Struct({ adminId: AdminId });
