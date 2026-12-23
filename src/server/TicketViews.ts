/** The lists of tickets that staff keep. What they count is what the one who asks sees. */
import { eq } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { TicketViewId } from "#domain/Ids";
import { grants } from "#domain/Permission";
import type { TicketViewInput, ViewReader } from "#domain/TicketViews";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, known as certain } from "./Operation.ts";
import { self } from "./Staff.ts";

const { ticketViews } = tables;

type Row = typeof ticketViews.$inferSelect;

const readerOf = ({ adminId, roleId }: Row): ViewReader => {
  if (adminId !== null) return { _tag: "Self" };
  return roleId === null ? { _tag: "Everyone" } : { _tag: "Role", roleId };
};

/** The lists that the one who asks may read: their own, and those for their role. Whoever makes those for others sees all of these. */
const readable = Effect.gen(function* () {
  const { id, permissions, roleId } = yield* self;
  const mayShare = grants(permissions, "settings.change");
  const isNull = true as const;
  const ofRole = mayShare ? {} : { roleId: { OR: [{ isNull }, { eq: roleId }] } };
  return { mayShare, where: { OR: [{ adminId: id }, { adminId: { isNull }, ...ofRole }] } };
});

export const all = Effect.gen(function* () {
  const { read } = yield* Database;
  const { where } = yield* readable;
  const found = yield* read.query.ticketViews.findMany({ where, orderBy: { name: "asc", id: "asc" } });
  return Array.map(found, (row) => ({ id: row.id, name: row.name, conditions: row.conditions, reader: readerOf(row) }));
});

export const known = Effect.fn("TicketViews.known")(function* (id: TicketViewId) {
  const { read } = yield* Database;
  const { mayShare, where } = yield* readable;
  return { mayShare, ...(yield* asked(read.query.ticketViews.findFirst({ where: { AND: [{ id }, where] } }))) };
});

/** What is kept of a list. The one who keeps it for others has to be allowed to. */
const columnsOf = Effect.fnUntraced(function* ({ conditions, name, reader }: TicketViewInput) {
  const { id, permissions } = yield* self;
  if (reader._tag !== "Self" && !grants(permissions, "settings.change")) return yield* refuse("list_for_others");
  return {
    name,
    conditions,
    adminId: reader._tag === "Self" ? id : null,
    roleId: reader._tag === "Role" ? reader.roleId : null,
  };
});

/** The log does not tell of what somebody keeps for themselves. */
const saved = ({ name, reader }: Pick<TicketViewInput, "name" | "reader">) =>
  reader._tag === "Self" ? Effect.void : audit({ _tag: "RecordSaved", record: "ticketView", name });

export const add = Effect.fn("TicketViews.add")(function* (input: TicketViewInput) {
  const writer = yield* Writer;
  const { id } = yield* certain(
    first(
      writer
        .insert(ticketViews)
        .values(yield* columnsOf(input))
        .returning({ id: ticketViews.id }),
    ),
  );
  yield* saved(input);
  return id;
});

/** A list that the one who acts may change. */
const own = Effect.fnUntraced(function* (id: TicketViewId) {
  const { mayShare, ...view } = yield* known(id);
  return view.adminId === null && !mayShare ? yield* refuse("list_for_others") : view;
});

export const edit = Effect.fn("TicketViews.edit")(function* (id: TicketViewId, input: TicketViewInput) {
  const writer = yield* Writer;
  yield* own(id);
  yield* writer
    .update(ticketViews)
    .set(yield* columnsOf(input))
    .where(eq(ticketViews.id, id));
  yield* saved(input);
});

export const remove = Effect.fn("TicketViews.remove")(function* (id: TicketViewId) {
  const writer = yield* Writer;
  const { adminId, name } = yield* own(id);
  yield* writer.delete(ticketViews).where(eq(ticketViews.id, id));
  if (adminId === null) yield* audit({ _tag: "RecordDeleted", record: "ticketView", name });
});
