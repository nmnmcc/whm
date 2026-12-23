/** What the staff write down for themselves, and for each other on a board. */
import { Schema } from "effect";

import { BoardNoteId, RoleId } from "./Ids.ts";
import { Line, Notes } from "./Text.ts";
import { Hue } from "./Vocabulary.ts";

/** A notebook belongs to one administrator. */
export const Notebook = Schema.Struct({ text: Notes });
export type Notebook = typeof Notebook.Type;

const Roles = Schema.Array(RoleId).check(Schema.isUnique());

export const BoardNoteInput = Schema.Struct({
  title: Line,
  text: Notes,
  hue: Schema.NullOr(Hue),
  /** The roles that read it. Everyone does if there are none. */
  readers: Roles,
  /** The roles that change it, and read it as well. Whoever reads it does if there are none. */
  editors: Roles,
});
export type BoardNoteInput = typeof BoardNoteInput.Type;

export const BoardNoteView = Schema.Struct({
  ...BoardNoteInput.fields,
  id: BoardNoteId,
  author: Schema.NullOr(Schema.String),
  changedAt: Schema.DateTimeUtc,
  mayChange: Schema.Boolean,
});
export type BoardNoteView = typeof BoardNoteView.Type;

export const BoardFilter = Schema.Struct({
  /** Only what is meant for the role of the one who asks, or for everyone. */
  whose: Schema.optionalKey(Schema.Literal("mine")),
});
export type BoardFilter = typeof BoardFilter.Type;

/** What somebody may do with a note by their role. Whoever wrote it and who may do everything need none. */
export const allows = ({ editors, readers }: Pick<BoardNoteInput, "editors" | "readers">, role: RoleId) => {
  const mayRead = readers.length === 0 || readers.includes(role) || editors.includes(role);
  return { mayRead, mayChange: editors.length === 0 ? mayRead : editors.includes(role) };
};
