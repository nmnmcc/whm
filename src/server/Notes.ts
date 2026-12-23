/** The board that all the staff share, and the notebook of each. */
import { eq } from "drizzle-orm";
import { Array, Effect, Struct } from "effect";

import { NotFound } from "#domain/Errors";
import type { AdminId, BoardNoteId } from "#domain/Ids";
import { allows, type BoardFilter, type BoardNoteInput, type BoardNoteView, type Notebook } from "#domain/Notes";
import { grants } from "#domain/Permission";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, known, Office } from "./Operation.ts";
import { self } from "./Staff.ts";

const { boardNoteRoles, boardNotes, notebooks } = tables;

const all = Effect.gen(function* () {
  const { read } = yield* Database;
  const { id: me, permissions, roleId } = yield* self;
  const found = yield* read.query.boardNotes.findMany({
    with: { author: { columns: { id: true, name: true } }, roles: true },
    orderBy: { changedAt: "desc" },
  });
  return Array.flatMap(found, ({ author, changedAt, hue, id, roles, text, title }): ReadonlyArray<BoardNoteView> => {
    const named = (mayChange: boolean) =>
      Array.map(
        Array.filter(roles, (role) => role.mayChange === mayChange),
        Struct.get("roleId"),
      );
    const lists = { readers: named(false), editors: named(true) };
    const isFree = author?.id === me || grants(permissions, "all");
    const { mayChange, mayRead } = isFree ? { mayChange: true, mayRead: true } : allows(lists, roleId);
    return mayRead ? [{ id, title, text, hue, changedAt, ...lists, author: author?.name ?? null, mayChange }] : [];
  });
});

/** The notes that the one who asks may read, the latest change first. */
export const board = Effect.fn("Notes.board")(function* ({ whose }: BoardFilter) {
  const notes = yield* all;
  const { roleId } = yield* self;
  return whose === undefined ? notes : Array.filter(notes, (note) => allows(note, roleId).mayRead);
});

/** The roles that a note can be for. */
export const roles = Database.use(({ read }) =>
  read.query.roles.findMany({ columns: { id: true, name: true }, orderBy: { name: "asc" } }),
).pipe(Effect.withSpan("Notes.roles"));

/** A note that the one who acts may change. To them, one that they may not read does not exist. */
const changeable = Effect.fnUntraced(function* (id: BoardNoteId) {
  const note = yield* Effect.mapError(
    Effect.fromOption(Array.findFirst(yield* all, (one) => one.id === id)),
    () => new NotFound(),
  );
  return note.mayChange ? note : yield* refuse("note_not_yours");
});

const name = Effect.fnUntraced(function* (noteId: BoardNoteId, { editors, readers }: BoardNoteInput) {
  const writer = yield* Writer;
  yield* writer.delete(boardNoteRoles).where(eq(boardNoteRoles.noteId, noteId));
  const rows = [
    ...Array.map(readers, (roleId) => ({ noteId, roleId, mayChange: false })),
    ...Array.map(editors, (roleId) => ({ noteId, roleId, mayChange: true })),
  ];
  if (Array.isReadonlyArrayNonEmpty(rows)) yield* writer.insert(boardNoteRoles).values(rows);
});

export const add = Effect.fn("Notes.add")(function* (input: BoardNoteInput) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { id: authorId } = yield* self;
  const { hue, text, title } = input;
  const { id } = yield* known(
    first(
      writer.insert(boardNotes).values({ hue, text, title, authorId, changedAt: now }).returning({ id: boardNotes.id }),
    ),
  );
  yield* name(id, input);
  yield* audit({ _tag: "RecordSaved", record: "boardNote", name: title });
  return id;
});

export const edit = Effect.fn("Notes.edit")(function* (id: BoardNoteId, input: BoardNoteInput) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* changeable(id);
  const { hue, text, title } = input;
  yield* writer.update(boardNotes).set({ hue, text, title, changedAt: now }).where(eq(boardNotes.id, id));
  yield* name(id, input);
  yield* audit({ _tag: "RecordSaved", record: "boardNote", name: title });
});

export const remove = Effect.fn("Notes.remove")(function* (id: BoardNoteId) {
  const writer = yield* Writer;
  const { title } = yield* changeable(id);
  yield* writer.delete(boardNotes).where(eq(boardNotes.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "boardNote", name: title });
});

/** What somebody has noted down for themselves. */
export const notebookOf = Effect.fn("Notes.notebookOf")(function* (id: AdminId) {
  const { read } = yield* Database;
  const { name: owner } = yield* asked(read.query.admins.findFirst({ where: { id }, columns: { name: true } }));
  const found = yield* read.query.notebooks.findFirst({ where: { adminId: id } });
  return { name: owner, text: found?.text ?? "" };
});

export const notebook = Effect.flatMap(self, ({ id }) => notebookOf(id));

/** Writes into the own notebook. The log does not say so, as it is a matter of one's own. */
export const write = Effect.fn("Notes.write")(function* ({ text }: Notebook) {
  const writer = yield* Writer;
  const { id: adminId } = yield* self;
  yield* writer
    .insert(notebooks)
    .values({ adminId, text })
    .onConflictDoUpdate({ target: notebooks.adminId, set: { text } });
});
