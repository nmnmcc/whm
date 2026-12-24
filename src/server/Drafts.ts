/**
 * What staff have begun to write in tickets, which is there again on another
 * device, and who has a ticket open, so that no two of them answer at once.
 */
import { and, eq, lt, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, pipe, Record, String, Struct } from "effect";

import {
  above,
  blankDraft,
  type DraftInput,
  type Drafts,
  type DraftView,
  presence,
  type Present,
  type PresentInTicket,
  type Sending,
  type Unsent,
} from "#domain/Drafts";
import type { AdminId, TicketId } from "#domain/Ids";

import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, first, known, Office } from "./Operation.ts";
import { colleague, looked, seenBy, sighted, takerOf } from "./Support.ts";

const { ticketDrafts, ticketVisits } = tables;

/** Who acts, and the ticket that they see under this ID. */
const here = Effect.fnUntraced(function* (id: TicketId) {
  const who = yield* colleague;
  return { adminId: who.adminId, ticketId: yield* sighted(who, id) };
});

const named = { columns: { id: true, name: true } } as const;

type Row = typeof ticketDrafts.$inferSelect;

export const draftOf = (row: Row): DraftView =>
  Struct.pick(row, ["changedAt", "internal", "message", "note", "unsent"]);

/** What becomes of a ticket with an answer that waits. */
export const sendingOf = (
  ticket: Pick<typeof tables.tickets.$inferSelect, "assigneeId">,
  { adminId, answer, sendsAt }: Pick<typeof tables.ticketSendings.$inferSelect, "adminId" | "answer" | "sendsAt">,
  files: number,
): Sending => {
  const { internal = false, message, note = "", status } = answer;
  return {
    message,
    internal,
    note,
    files,
    sendsAt,
    status: status ?? (internal ? null : "answered"),
    assigneeId: takerOf(ticket, adminId, answer),
  };
};

export const view = Effect.fn("Drafts.view")(function* (id: TicketId) {
  const { read } = yield* Database;
  const { adminId, ticketId } = yield* here(id);
  const found = yield* read.query.ticketDrafts.findMany({
    where: { ticketId },
    with: { admin: named },
    orderBy: { changedAt: "desc" },
  });
  const sent = yield* read.query.ticketSendings.findFirst({
    where: { ticketId, adminId },
    with: { files: true, ticket: { columns: { assigneeId: true } } },
  });
  return {
    own: pipe(
      Array.findFirst(found, (draft) => draft.adminId === adminId),
      Option.map(draftOf),
      Option.getOrNull,
    ),
    sending: pipe(
      Option.fromUndefinedOr(sent),
      Option.map(({ files, ticket, ...sending }) => sendingOf(ticket, sending, files.length)),
      Option.getOrNull,
    ),
    others: pipe(
      Array.filter(found, (draft) => draft.adminId !== adminId),
      Array.map(({ admin, ...draft }) => ({ ...admin, ...draftOf(draft) })),
    ),
  } satisfies Drafts;
});

const isOf = (ticketId: TicketId, adminId: AdminId) =>
  and(eq(ticketDrafts.ticketId, ticketId), eq(ticketDrafts.adminId, adminId));

const isEmpty = ({ message, note }: DraftInput) =>
  String.isEmpty(String.trim(message)) && String.isEmpty(String.trim(note));

/** Keeps what someone has written so far. That it came back stays with it until it is sent or thrown away. */
const keep = Effect.fnUntraced(function* (
  ticketId: TicketId,
  adminId: AdminId,
  draft: DraftInput & { readonly unsent?: Unsent },
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  if (isEmpty(draft)) {
    yield* writer.delete(ticketDrafts).where(isOf(ticketId, adminId));
    return null;
  }
  const kept = yield* first(
    writer
      .insert(ticketDrafts)
      .values({ ...draft, ticketId, adminId, begunAt: now, changedAt: now })
      .onConflictDoUpdate({
        target: [ticketDrafts.ticketId, ticketDrafts.adminId],
        set: {
          ...draft,
          changedAt: now,
          // Whoever comes back to it later begins to write again.
          begunAt: sql`case when ${lt(ticketDrafts.changedAt, DateTime.subtractDuration(now, presence))}
          then excluded.begun_at else ${ticketDrafts.begunAt} end`,
        },
      })
      .returning(),
  );
  return draftOf(yield* known(Effect.succeed(kept)));
});

/** Keeps a draft of the one who acts, or forgets it if nothing is in it any more. */
export const save = Effect.fn("Drafts.save")(function* (id: TicketId, draft: DraftInput) {
  const { adminId, ticketId } = yield* here(id);
  return yield* keep(ticketId, adminId, draft);
});

/** What somebody was about to send, above what they have begun since. */
export const putBack = Effect.fnUntraced(function* (
  ticketId: TicketId,
  adminId: AdminId,
  draft: DraftInput,
  unsent?: Unsent,
) {
  const writer = yield* Writer;
  const begun = yield* first(writer.select().from(ticketDrafts).where(isOf(ticketId, adminId)));
  return yield* keep(ticketId, adminId, {
    ...above(draft, begun ?? blankDraft),
    ...(unsent === undefined ? {} : { unsent }),
  });
});

/** Goes on with the draft of a colleague, below what one has written oneself. */
export const take = Effect.fn("Drafts.take")(function* (id: TicketId, from: AdminId) {
  const writer = yield* Writer;
  const { adminId, ticketId } = yield* here(id);
  const theirs = yield* asked(first(writer.delete(ticketDrafts).where(isOf(ticketId, from)).returning()));
  const own = yield* first(writer.select().from(ticketDrafts).where(isOf(ticketId, adminId)));
  return yield* asked(
    keep(ticketId, adminId, above(own ?? blankDraft, theirs)).pipe(Effect.map((kept) => kept ?? undefined)),
  );
});

/** Who else has some tickets open, with what they write there. */
const presentIn = Effect.fnUntraced(function* (where: { readonly ticketId?: TicketId }) {
  // It becomes another one as time goes by.
  yield* beyond;
  const { read } = yield* Database;
  const { now } = yield* Office;
  const who = yield* colleague;
  const since = { gte: DateTime.subtractDuration(now, presence) };
  const others = { ...where, adminId: { ne: who.adminId }, ticket: seenBy(who) };
  const visits = yield* read.query.ticketVisits.findMany({
    where: { ...others, seenAt: since },
    with: { admin: named },
    orderBy: { begunAt: "asc", adminId: "asc" },
  });
  const drafts = yield* read.query.ticketDrafts.findMany({ where: { ...others, changedAt: since } });
  return Array.map(visits, ({ admin, begunAt, ticketId }) => ({
    ticketId,
    present: {
      ...admin,
      since: begunAt,
      writes: pipe(
        Array.findFirst(drafts, (draft) => draft.ticketId === ticketId && draft.adminId === admin.id),
        Option.map(({ begunAt: from, internal }) => ({ internal, since: from })),
        Option.getOrNull,
      ),
    } satisfies Present,
  }));
});

/** Says that the one who acts has a ticket open, and answers who else has. */
export const arrive = Effect.fn("Drafts.arrive")(function* (id: TicketId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { adminId, ticketId } = yield* here(id);
  yield* writer
    .insert(ticketVisits)
    .values({ ticketId, adminId, begunAt: now, seenAt: now })
    .onConflictDoUpdate({
      target: [ticketVisits.ticketId, ticketVisits.adminId],
      set: {
        seenAt: now,
        begunAt: sql`case when ${lt(ticketVisits.seenAt, DateTime.subtractDuration(now, presence))}
          then excluded.begun_at else ${ticketVisits.begunAt} end`,
      },
    });
  yield* looked(ticketId, adminId);
  return Array.map(yield* presentIn({ ticketId }), Struct.get("present"));
});

/** Says that the one who acts has closed the page of a ticket. One that is gone by then nobody has open. */
export const leave = Effect.fn("Drafts.leave")(function* (id: TicketId) {
  const writer = yield* Writer;
  const { adminId } = yield* colleague;
  yield* writer.delete(ticketVisits).where(and(eq(ticketVisits.ticketId, id), eq(ticketVisits.adminId, adminId)));
});

/** Who else has a ticket open, for the list of tickets. */
export const present = Effect.map(presentIn({}), (visits): ReadonlyArray<PresentInTicket> =>
  Array.map(Record.values(Array.groupBy(visits, Struct.get("ticketId"))), (each) => ({
    ticketId: Array.headNonEmpty(each).ticketId,
    present: Array.map(each, Struct.get("present")),
  })),
).pipe(Effect.withSpan("Drafts.present"));
