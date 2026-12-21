/** What staff note about a customer for each other. Whoever a note names with an @ gets a mail about it. */
import { and, eq } from "drizzle-orm";
import { Array, Effect, pipe, Struct } from "effect";

import type { NoteInput, NoteView } from "#domain/CustomerNotes";
import type { CustomerId, CustomerNoteId } from "#domain/Ids";
import { mentionedIn } from "#domain/Mentions";
import { grants } from "#domain/Permission";

import { Actor } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import { customerNotes } from "./database/schema/index.ts";
import { mailAdmin } from "./Jobs.ts";
import { Account, asked, auditAccount, first, Office } from "./Operation.ts";

/** The colleagues who see customers, and so can be named in a note. */
export const colleagues = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read.query.admins.findMany({
    where: { disabled: false },
    orderBy: { name: "asc", id: "asc" },
    columns: { id: true, name: true },
    with: { role: { columns: { permissions: true } } },
  });
  return pipe(
    found,
    Array.filter(({ role }) => grants(role.permissions, "customers")),
    Array.map(Struct.pick(["id", "name"])),
  );
}).pipe(Effect.withSpan("CustomerNotes.colleagues"));

/** Tells the colleagues whom a note names, but for its author. */
const tell = Effect.fnUntraced(function* (id: CustomerNoteId, text: string, before = "") {
  const actor = yield* Actor;
  const others = Array.filter(yield* colleagues, (colleague) => actor._tag !== "Admin" || colleague.id !== actor.id);
  // Who was named before knows of it already.
  const known = mentionedIn(before, others);
  const named = Array.filter(mentionedIn(text, others), ({ id: one }) => !Array.some(known, (each) => each.id === one));
  yield* Effect.forEach(named, (colleague) => mailAdmin(colleague.id, { _tag: "StaffNoteMention", noteId: id }), {
    discard: true,
  });
});

const selected = {
  columns: { id: true, text: true, sticky: true, createdAt: true, editedAt: true },
  with: { admin: { columns: { id: true, name: true } } },
} as const;

const viewOf = ({ admin, ...note }: { readonly admin: NoteView["author"] } & Omit<NoteView, "author">): NoteView => ({
  ...note,
  author: admin,
});

/** The notes of a customer, those that stick first, and then the newest first. */
export const list = Effect.fn("CustomerNotes.list")(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  yield* asked(read.query.customers.findFirst({ where: { id: customerId }, columns: { id: true } }));
  const found = yield* read.query.customerNotes.findMany({
    ...selected,
    where: { customerId },
    orderBy: { sticky: "desc", id: "desc" },
  });
  return Array.map(found, viewOf);
});

/** The notes that are in sight wherever the customer is. */
export const sticky = Effect.fn("CustomerNotes.sticky")(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  const found = yield* read.query.customerNotes.findMany({
    ...selected,
    where: { customerId, sticky: true },
    orderBy: { id: "desc" },
  });
  return Array.map(found, viewOf);
});

export const add = Effect.fn("CustomerNotes.add")(function* ({ sticky: isSticky, text }: NoteInput) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { customer } = yield* Account;
  const { id } = yield* asked(
    first(
      writer
        .insert(customerNotes)
        .values({
          customerId: customer.id,
          adminId: actor._tag === "Admin" ? actor.id : null,
          text,
          sticky: isSticky,
        })
        .returning({ id: customerNotes.id }),
    ),
  );
  yield* tell(id, text);
  yield* auditAccount({ _tag: "NoteAdded", sticky: isSticky });
  return id;
});

/** One of the account, locked for a change. */
const noteOf = Effect.fnUntraced(function* (id: CustomerNoteId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  return yield* asked(
    first(
      writer
        .select()
        .from(customerNotes)
        .where(and(eq(customerNotes.id, id), eq(customerNotes.customerId, customer.id)))
        .for("update"),
    ),
  );
});

/** Changes a note. Colleagues whom it names only now hear of it. */
export const edit = Effect.fn("CustomerNotes.edit")(function* (
  id: CustomerNoteId,
  { sticky: isSticky, text }: NoteInput,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const before = yield* noteOf(id);
  if (before.text === text && before.sticky === isSticky) return;
  yield* writer
    .update(customerNotes)
    .set({ text, sticky: isSticky, editedAt: before.text === text ? before.editedAt : now })
    .where(eq(customerNotes.id, id));
  yield* tell(id, text, before.text);
  yield* auditAccount({ _tag: "NoteEdited", sticky: isSticky });
});

export const remove = Effect.fn("CustomerNotes.remove")(function* (id: CustomerNoteId) {
  const writer = yield* Writer;
  yield* noteOf(id);
  yield* writer.delete(customerNotes).where(eq(customerNotes.id, id));
  yield* auditAccount({ _tag: "NoteRemoved" });
});
