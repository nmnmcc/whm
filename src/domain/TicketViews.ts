/** Lists of tickets that staff keep under a name, for themselves or for others. */
import { Schema } from "effect";

import { AdminId, RoleId, TicketViewId } from "./Ids.ts";
import { Line } from "./Text.ts";
import { ListConditions } from "./TicketConditions.ts";

/** Who has a list. */
export const ViewReader = Schema.TaggedUnion({ Self: {}, Role: { roleId: RoleId }, Everyone: {} });
export type ViewReader = typeof ViewReader.Type;

export const TicketViewInput = Schema.Struct({
  name: Line,
  conditions: ListConditions,
  /** Only whoever may change settings makes a list for others, and changes it. */
  reader: ViewReader,
});
export type TicketViewInput = typeof TicketViewInput.Type;

export const TicketViewEntry = Schema.Struct({
  ...TicketViewInput.fields,
  id: TicketViewId,
  /** How many tickets the one who asks sees there. */
  count: Schema.Int,
});
export type TicketViewEntry = typeof TicketViewEntry.Type;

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
