/** What is on the desks of those who answer tickets. */
import { Schema } from "effect";

import { AdminId } from "./Ids.ts";

/** What is on the desk of the one who asks: the tickets that wait for staff, among those that they see. */
export const TicketDesk = Schema.Struct({
  waiting: Schema.Int,
  /** Since when the one waits that has waited longest. */
  longest: Schema.NullOr(Schema.DateTimeUtc),
  /** Those that the one who asks takes care of. */
  own: Schema.Int,
  /** Those that nobody takes care of. */
  unassigned: Schema.Int,
  /** Those whose answer was due before now. */
  late: Schema.Int,
});
export type TicketDesk = typeof TicketDesk.Type;

/** What a colleague has to do and has done, in the tickets that the one who asks sees. */
export const DeskOfColleague = Schema.Struct({
  id: AdminId,
  name: Schema.String,
  /** The tickets that they take care of and that are not done. */
  open: Schema.Int,
  /** Those of them that wait for staff. */
  waiting: Schema.Int,
  answersToday: Schema.Int,
  /** Half of their first answers of the last seven days came sooner, by the clock. */
  firstAnswerMinutes: Schema.NullOr(Schema.Int),
});
export type DeskOfColleague = typeof DeskOfColleague.Type;
