/** What can be the matter with a ticket: the statuses that wsctl sets by itself, and those that an operator adds. */
import { Schema } from "effect";

import { OwnTicketStatusId } from "./Ids.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";
import { Hue, TicketMeaning, UsualTicketStatus } from "./Vocabulary.ts";

export const TicketStatusId = Schema.Union([UsualTicketStatus, OwnTicketStatusId]);
export type TicketStatusId = typeof TicketStatusId.Type;

export const isUsual = Schema.is(UsualTicketStatus);

/** The status of a ticket, with all that is shown of it. */
export const TicketStatus = Schema.Struct({
  id: TicketStatusId,
  /** Is empty if wsctl has a word for it. */
  name: TranslatedNotes,
  hue: Schema.NullOr(Hue),
  meaning: TicketMeaning,
});
export type TicketStatus = typeof TicketStatus.Type;

const looks = {
  hue: Schema.NullOr(Hue),
  meaning: TicketMeaning,
  position: Schema.Int,
};

/** A status that the operator adds. */
export const TicketStatusInput = Schema.Struct({ name: TranslatedLine, ...looks });
export type TicketStatusInput = typeof TicketStatusInput.Type;

/** What can be changed of any status. One that wsctl sets by itself can do without a name, and keeps its meaning. */
export const TicketStatusEdit = Schema.Struct({ name: TranslatedNotes, ...looks });
export type TicketStatusEdit = typeof TicketStatusEdit.Type;

export const TicketStatusView = Schema.Struct({ ...TicketStatus.fields, position: Schema.Int });
export type TicketStatusView = typeof TicketStatusView.Type;

/** What a status can mean. Only one that wsctl sets by itself is bound, as wsctl counts on it. */
export const meaningsOf = (id: TicketStatusId): ReadonlyArray<TicketMeaning> =>
  id === "open" || id === "customer_reply"
    ? ["waiting"]
    : id === "closed"
      ? ["done"]
      : id === "answered"
        ? ["resting", "held"]
        : TicketMeaning.literals;
