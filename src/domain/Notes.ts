/**
 * What staff write down, for themselves and for each other. A note belongs to whoever wrote it: they decide who reads it,
 * and may let these change what it says. Whoever may do everything can do all of that as well.
 */
import { Schema, Struct } from "effect";

import { AdminId, StaffNoteId, StaffNoteVersionId } from "./Ids.ts";
import { RecordId, Related, RelatedKind } from "./Matter.ts";
import { Reader } from "./Reader.ts";
import { Hit } from "./Search.ts";
import { Colleague } from "./Support.ts";
import { Body, Line, OptionalLine } from "./Text.ts";

/** How long a note can be. */
export const longestNote = 20_000;

/** What a note says. */
export const StaffNoteText = Schema.Struct({
  title: Line,
  /** Markdown. A line such as `- [ ] Call the bank` has a box that is ticked where the note is read. */
  text: Body.check(Schema.isMaxLength(longestNote)),
});
export type StaffNoteText = typeof StaffNoteText.Type;

/** A note with everything that its author decides. */
export const StaffNoteInput = Schema.Struct({
  ...StaffNoteText.fields,
  /** Who reads it: whoever wrote it alone, those with a role, or everyone. */
  reader: Reader,
  /** Whether those who read it can change what it says as well. */
  readersChange: Schema.Boolean,
  /** Whether it comes before the others. */
  pinned: Schema.Boolean,
  /** The record that it is about, on whose page it stands as well. */
  about: Schema.NullOr(Related),
});
export type StaffNoteInput = typeof StaffNoteInput.Type;

export const PinnedNote = StaffNoteInput.mapFields(Struct.pick(["pinned"]));

/**
 * What somebody may do with a note: only read what it says now, change that and see what it said before, or everything.
 * That is to decide who reads it, what it is about and where it stands, and to delete it.
 */
export const NoteRight = Schema.Literals(["read", "write", "all"]);
export type NoteRight = typeof NoteRight.Type;

export const StaffNoteEntry = Schema.Struct({
  ...Struct.omit(StaffNoteInput.fields, ["about", "text"]),
  id: StaffNoteId,
  author: Colleague,
  /** What it is about, as far as the one who asks may see that. */
  about: Schema.NullOr(Hit),
  /** How many boxes it has, and how many of them are ticked. */
  boxes: Schema.Struct({ ticked: Schema.Int, all: Schema.Int }),
  /** When it was last saved. A box that is ticked does not count. */
  changedAt: Schema.DateTimeUtc,
  /** What the one who asks may do with it. */
  right: NoteRight,
});
export type StaffNoteEntry = typeof StaffNoteEntry.Type;

const Version = Schema.Struct({ id: StaffNoteVersionId, editor: Colleague, changedAt: Schema.DateTimeUtc });

export const StaffNoteView = Schema.Struct({
  ...StaffNoteEntry.fields,
  text: Schema.String,
  /** One for each time that it was saved, the latest first. Whoever may only read the note gets none. */
  versions: Schema.Array(Version),
});
export type StaffNoteView = typeof StaffNoteView.Type;

const Written = Schema.Struct({ title: Schema.String, text: Schema.String });

export const StaffNoteVersion = Schema.Struct({
  ...Version.fields,
  ...Written.fields,
  /** What the version before said, if there was one. */
  before: Schema.NullOr(Written),
});
export type StaffNoteVersion = typeof StaffNoteVersion.Type;

export const StaffNoteFilter = Schema.Struct({
  /** Each of these words has to be in its title or its text. */
  search: Schema.optionalKey(OptionalLine),
  /** Only what this administrator wrote. What a colleague alone reads is only found by this. */
  author: Schema.optionalKey(AdminId),
  /** Only what others read as well, or only what its author alone reads. */
  readers: Schema.optionalKey(Schema.Literals(["others", "author"])),
  /** Only what is about records of a kind. */
  kind: Schema.optionalKey(RelatedKind),
  /** Only what is about the record with this ID. */
  about: Schema.optionalKey(RecordId),
  before: Schema.optionalKey(StaffNoteId),
});
export type StaffNoteFilter = typeof StaffNoteFilter.Type;

export const StaffNotes = Schema.Struct({
  entries: Schema.Array(StaffNoteEntry),
  isLast: Schema.Boolean,
  /** How many there are, whichever readers were asked for. */
  counts: Schema.Struct({ others: Schema.Int, author: Schema.Int }),
});
export type StaffNotes = typeof StaffNotes.Type;

/** One of the boxes in a note. */
export const TickedBox = Schema.Struct({
  /** Its place among the boxes of the note, from 0. */
  box: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: longestNote })),
  /** What stands beside it. If something else does by now, it is not there. */
  title: Schema.String,
  isTicked: Schema.Boolean,
});
export type TickedBox = typeof TickedBox.Type;
