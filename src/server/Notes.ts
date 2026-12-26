/** What staff write down, for themselves and for each other, with all that a note has said before. */
import { and, desc, eq, ne, or, sql } from "drizzle-orm";
import { Array, Effect, HashMap, Option } from "effect";

import { NotFound } from "#domain/Errors";
import type { StaffNoteId, StaffNoteVersionId } from "#domain/Ids";
import { boxesOf, ticked } from "#domain/Markdown";
import type {
  NoteRight,
  StaffNoteEntry,
  StaffNoteFilter,
  StaffNoteInput,
  StaffNotes,
  StaffNoteText,
  StaffNoteVersion,
  StaffNoteView,
  TickedBox,
} from "#domain/Notes";
import { pageOf, size } from "#domain/Page";
import { grants } from "#domain/Permission";
import type { Reader } from "#domain/Reader";
import type { Hit } from "#domain/Search";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { matching, searchable } from "./database/Search.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import * as Search from "./Search.ts";
import { self } from "./Staff.ts";

const { admins, staffNotes, staffNoteVersions } = tables;

type Note = typeof staffNotes.$inferSelect;
type Version = typeof staffNoteVersions.$inferSelect;

/** Whether a version is the one that holds. */
export const isLatest = sql`not exists (select from ${staffNoteVersions} as later
  where later.note_id = ${staffNoteVersions.noteId} and later.id > ${staffNoteVersions.id})`;

/** Which notes the one who asks may read, and what they may do with one of these. */
const access = Effect.gen(function* () {
  const { id: me, permissions, roleId } = yield* self;
  const isFree = grants(permissions, "all");
  return {
    me,
    isReadable: isFree
      ? undefined
      : or(eq(staffNotes.authorId, me), eq(staffNotes.roleId, roleId), eq(staffNotes.reader, "Everyone")),
    rightTo: ({ authorId, readersChange }: Note): NoteRight => {
      if (isFree || authorId === me) return "all";
      return readersChange ? "write" : "read";
    },
  };
});

/** Notes with what they say now. */
const current = Effect.map(Database, ({ read }) =>
  read
    .select({ note: staffNotes, version: staffNoteVersions, author: { id: admins.id, name: admins.name } })
    .from(staffNotes)
    .innerJoin(staffNoteVersions, and(eq(staffNoteVersions.noteId, staffNotes.id), isLatest))
    .innerJoin(admins, eq(admins.id, staffNotes.authorId))
    .$dynamic(),
);

interface Found extends Pick<StaffNoteEntry, "author"> {
  readonly note: Note;
  readonly version: Version;
}

const readerOf = ({ reader, roleId }: Note): Reader =>
  roleId === null ? { _tag: reader === "Everyone" ? "Everyone" : "Self" } : { _tag: "Role", roleId };

/** What a list says of a note, once it is known what may be done with it, and what the records are that notes are about. */
const entryOf =
  (rightTo: (note: Note) => NoteRight, hits: HashMap.HashMap<string, Hit>) =>
  ({ author, note, version }: Found): StaffNoteEntry => {
    const boxes = boxesOf(version.text);
    return {
      id: note.id,
      title: version.title,
      author,
      reader: readerOf(note),
      readersChange: note.readersChange,
      pinned: note.pinned,
      about: note.about === null ? null : Option.getOrNull(HashMap.get(hits, note.about.id)),
      boxes: { ticked: Array.countBy(boxes, ({ isTicked }) => isTicked), all: boxes.length },
      changedAt: version.createdAt,
      right: rightTo(note),
    };
  };

/** What makes the entries of notes that were found. */
const describing = Effect.fnUntraced(function* (found: ReadonlyArray<Found>) {
  const { rightTo } = yield* access;
  const related = Array.flatMap(found, ({ note: { about } }) => Array.fromNullishOr(about));
  return entryOf(rightTo, yield* Search.shownAll(related));
});

/**
 * The notes that the one who asks may read: those at the top, and then what was saved last. Whoever may read what a
 * colleague wrote for themselves gets it only by asking for what that colleague wrote.
 */
export const list = Effect.fn("Notes.list")(function* (filter: StaffNoteFilter) {
  const { about, author, before, kind, readers, search } = filter;
  const { read } = yield* Database;
  const { isReadable, me } = yield* access;
  const isOwn = eq(staffNotes.reader, "Self");
  const isAsked = and(
    isReadable,
    author === undefined
      ? or(ne(staffNotes.reader, "Self"), eq(staffNotes.authorId, me))
      : eq(staffNotes.authorId, author),
    kind === undefined ? undefined : sql`${staffNotes.about} ->> '_tag' = ${kind}`,
    about === undefined ? undefined : sql`${staffNotes.about} ->> 'id' = ${about}`,
    matching(search, searchable.staffNote(staffNoteVersions)),
  );
  const counts = yield* known(
    first(
      read
        .select({
          others: sql<number>`count(*) filter (where not (${isOwn}))`.mapWith(Number),
          author: sql<number>`count(*) filter (where ${isOwn})`.mapWith(Number),
        })
        .from(staffNotes)
        .innerJoin(staffNoteVersions, and(eq(staffNoteVersions.noteId, staffNotes.id), isLatest))
        .where(isAsked),
    ),
  );
  const found = yield* (yield* current)
    .where(
      and(
        isAsked,
        readers === undefined ? undefined : readers === "author" ? isOwn : ne(staffNotes.reader, "Self"),
        before === undefined
          ? undefined
          : sql`(${staffNotes.pinned}, ${staffNoteVersions.id}) < (select noted.pinned, said.id
              from ${staffNotes} as noted join ${staffNoteVersions} as said on said.note_id = noted.id
              where noted.id = ${before} order by said.id desc limit 1)`,
      ),
    )
    .orderBy(desc(staffNotes.pinned), desc(staffNoteVersions.id))
    .limit(size + 1);
  const { entries, isLast } = pageOf(found);
  return { entries: Array.map(entries, yield* describing(entries)), isLast, counts } satisfies StaffNotes;
});

/** A note that the one who asks may read. For others it is not there. */
const one = Effect.fnUntraced(function* (id: StaffNoteId) {
  const { isReadable } = yield* access;
  return yield* asked(first((yield* current).where(and(eq(staffNotes.id, id), isReadable))));
});

/**
 * A note that the one who asks may read, and whether what it said before is there for them too. It is for those who may
 * change what it says. Whoever only reads it does not learn what was taken out before they could.
 */
const remembered = Effect.fnUntraced(function* (id: StaffNoteId) {
  const { rightTo } = yield* access;
  const found = yield* one(id);
  return { found, isOpen: rightTo(found.note) !== "read" };
});

const withEditor = { editor: { columns: { id: true, name: true } } } as const;

export const view = Effect.fn("Notes.view")(function* (id: StaffNoteId) {
  const { read } = yield* Database;
  const { found, isOpen } = yield* remembered(id);
  const versions = isOpen
    ? yield* read.query.staffNoteVersions.findMany({
        where: { noteId: id },
        columns: { id: true, createdAt: true },
        with: withEditor,
        orderBy: { id: "desc" },
      })
    : [];
  return {
    ...(yield* describing([found]))(found),
    text: found.version.text,
    versions: Array.map(versions, ({ createdAt: changedAt, ...version }) => ({ ...version, changedAt })),
  } satisfies StaffNoteView;
});

/** What a note said once, and what it said before that. */
export const version = Effect.fn("Notes.version")(function* (noteId: StaffNoteId, id: StaffNoteVersionId) {
  const { read } = yield* Database;
  const { isOpen } = yield* remembered(noteId);
  if (!isOpen) return yield* new NotFound();
  const [said, before] = yield* read.query.staffNoteVersions.findMany({
    where: { noteId, id: { lte: id } },
    with: withEditor,
    orderBy: { id: "desc" },
    limit: 2,
  });
  if (said?.id !== id) return yield* new NotFound();
  const { createdAt: changedAt, editor, text, title } = said;
  return {
    id,
    editor,
    changedAt,
    title,
    text,
    before: before === undefined ? null : { title: before.title, text: before.text },
  } satisfies StaffNoteVersion;
});

/** A note with which the one who acts may do what they are about to. */
const held = Effect.fnUntraced(function* (id: StaffNoteId, needed: Exclude<NoteRight, "read">) {
  const writer = yield* Writer;
  // Two who change it at once do so one after the other.
  yield* asked(first(writer.select({ id: staffNotes.id }).from(staffNotes).where(eq(staffNotes.id, id)).for("update")));
  const found = yield* one(id);
  const { rightTo } = yield* access;
  const right = rightTo(found.note);
  return right === "all" || right === needed ? found : yield* refuse("note_not_yours");
});

const settingsOf = ({ about, pinned, reader, readersChange }: Omit<StaffNoteInput, "text" | "title">) => ({
  about,
  pinned,
  reader: reader._tag,
  roleId: reader._tag === "Role" ? reader.roleId : null,
  readersChange,
});

const save = Effect.fnUntraced(function* (noteId: StaffNoteId, { text, title }: StaffNoteText) {
  const writer = yield* Writer;
  const { now: createdAt } = yield* Office;
  const { id: editorId } = yield* self;
  yield* writer.insert(staffNoteVersions).values({ noteId, title, text, editorId, createdAt });
});

/** Has a note say something else, and keeps what it said. If it says the same, that is no version. */
const reword = (former: Version, said: StaffNoteText) =>
  former.title === said.title && former.text === said.text ? Effect.void : save(former.noteId, said);

/** What somebody writes for themselves alone is a matter of their own, and the log does not say so. */
const tell = (
  { reader }: Pick<Note, "reader">,
  _tag: "RecordDeleted" | "RecordSaved",
  { title: name }: Pick<Version, "title">,
) => (reader === "Self" ? Effect.void : audit({ _tag, record: "staffNote", name }));

export const add = Effect.fn("Notes.add")(function* (input: StaffNoteInput) {
  const writer = yield* Writer;
  const { id: authorId } = yield* self;
  if (input.about !== null) yield* Search.see(input.about);
  const settings = settingsOf(input);
  const { id } = yield* known(
    first(
      writer
        .insert(staffNotes)
        .values({ ...settings, authorId })
        .returning({ id: staffNotes.id }),
    ),
  );
  yield* save(id, input);
  yield* tell(settings, "RecordSaved", input);
  return id;
});

/** Changes what a note says. All that its author decides stays as it is. */
export const write = Effect.fn("Notes.write")(function* (id: StaffNoteId, said: StaffNoteText) {
  const { note, version: former } = yield* held(id, "write");
  yield* reword(former, said);
  yield* tell(note, "RecordSaved", said);
});

export const edit = Effect.fn("Notes.edit")(function* (id: StaffNoteId, input: StaffNoteInput) {
  const writer = yield* Writer;
  const { note, version: former } = yield* held(id, "all");
  const settings = settingsOf({ ...input, about: yield* Search.aboutOf(note.about, input.about) });
  yield* writer.update(staffNotes).set(settings).where(eq(staffNotes.id, id));
  yield* reword(former, input);
  // Of what others read until now, only what they could read is told.
  yield* settings.reader === "Self" ? tell(note, "RecordSaved", former) : tell(settings, "RecordSaved", input);
});

/** Puts a note before the others, or back among them. */
export const pin = Effect.fn("Notes.pin")(function* (id: StaffNoteId, pinned: boolean) {
  const writer = yield* Writer;
  const { note, version: said } = yield* held(id, "all");
  yield* writer.update(staffNotes).set({ pinned }).where(eq(staffNotes.id, id));
  yield* tell(note, "RecordSaved", said);
});

/** Ticks a box of a note, or takes the tick away. That is no version of its own. */
export const tick = Effect.fn("Notes.tick")(function* (id: StaffNoteId, box: TickedBox) {
  const writer = yield* Writer;
  const { note, version: said } = yield* held(id, "write");
  const text = yield* Effect.mapError(Effect.fromOption(ticked(said.text, box)), () => new NotFound());
  yield* writer.update(staffNoteVersions).set({ text }).where(eq(staffNoteVersions.id, said.id));
  yield* tell(note, "RecordSaved", said);
});

/** Deletes a note with all that it has said. */
export const remove = Effect.fn("Notes.remove")(function* (id: StaffNoteId) {
  const writer = yield* Writer;
  const { note, version: said } = yield* held(id, "all");
  yield* writer.delete(staffNotes).where(eq(staffNotes.id, id));
  yield* tell(note, "RecordDeleted", said);
});

/** The roles that something can be for. */
export const roles = Database.use(({ read }) =>
  read.query.roles.findMany({ columns: { id: true, name: true }, orderBy: { name: "asc" } }),
).pipe(Effect.withSpan("Notes.roles"));
