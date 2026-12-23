/** Who has a ticket open, and what they have begun to write there. */
import { Duration, Schema } from "effect";

import { AdminId, TicketId } from "./Ids.ts";
import { Notes } from "./Text.ts";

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

/** How long an answer waits before it is sent, so that whoever has written it can take it back. */
export const sendsAfter = Duration.seconds(30);

/** An answer that is on its way. */
export const Sending = Schema.Struct({ ...DraftInput.fields, files: Schema.Int, sendsAt: Schema.DateTimeUtc });
export type Sending = typeof Sending.Type;

export const DraftView = Schema.Struct({ ...DraftInput.fields, changedAt: Schema.DateTimeUtc });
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
