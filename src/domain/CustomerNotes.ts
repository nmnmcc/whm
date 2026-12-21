/**
 * What staff note about a customer for each other, such as "pays in cash". A
 * sticky note is in sight wherever the customer is: on each of its pages, and
 * in all of its tickets.
 */
import { Schema } from "effect";

import { CustomerNoteId } from "./Ids.ts";
import { Colleague } from "./Support.ts";
import { Body } from "./Text.ts";

export const NoteInput = Schema.Struct({
  /** Markdown. Whoever is named in it with an @ before the name gets a mail. */
  text: Body.check(Schema.isMaxLength(10_000)),
  sticky: Schema.Boolean,
});
export type NoteInput = typeof NoteInput.Type;

export const NoteView = Schema.Struct({
  ...NoteInput.fields,
  id: CustomerNoteId,
  /** Nobody is named for what was noted before there were notes of their own, or by someone who has gone. */
  author: Schema.NullOr(Colleague),
  createdAt: Schema.DateTimeUtc,
  editedAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type NoteView = typeof NoteView.Type;
