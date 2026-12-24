/**
 * Answers that wait for a moment before they are sent, so that whoever has written one can take it back. One that cannot
 * be sent then becomes a draft again, and its writer gets a mail: nobody looks at a ticket that they take for answered.
 */
import { and, eq, inArray, lte } from "drizzle-orm";
import { Array, DateTime, Effect, Schema, Struct } from "effect";

import { type DraftInput, sendsAfter } from "#domain/Drafts";
import { Refused, type Rule } from "#domain/Errors";
import type { AdminId, TicketId } from "#domain/Ids";
import type { StaffReplyInput } from "#domain/Support";

import { Actor } from "./Actor.ts";
import type { StoredFile } from "./Attachments.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Drafts from "./Drafts.ts";
import { mailAdmin } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { asked, first, inquiry, Office, onItsOwn, operation } from "./Operation.ts";
import { answerAsOrdered, asStaff, requireTaker } from "./Support.ts";

const { sendingFiles, ticketDrafts, ticketSendings } = tables;

type Row = typeof ticketSendings.$inferSelect;

const isOf = ({ adminId, ticketId }: Pick<Row, "adminId" | "ticketId">) =>
  and(eq(ticketSendings.ticketId, ticketId), eq(ticketSendings.adminId, adminId));

const draftIn = ({ internal = false, message, note = "" }: StaffReplyInput): DraftInput => ({
  internal,
  message,
  note,
});

/** Takes an answer from those that wait, with its files. There is none if it was sent or taken back in the meantime. */
const take = Effect.fnUntraced(function* (which: Pick<Row, "adminId" | "ticketId">) {
  const writer = yield* Writer;
  const files = yield* writer
    .select(Struct.pick(sendingFiles, ["name", "size", "storedAs", "storeId"]))
    .from(sendingFiles)
    .where(and(eq(sendingFiles.ticketId, which.ticketId), eq(sendingFiles.adminId, which.adminId)));
  const row = yield* first(writer.delete(ticketSendings).where(isOf(which)).returning());
  return row === undefined ? undefined : { ...row, files };
});

const send = ({ actor, answer, files, orderedAt, ticketId }: Row & { readonly files: ReadonlyArray<StoredFile> }) =>
  Effect.provideService(answerAsOrdered(ticketId, answer, files, orderedAt), Actor, actor);

/** Orders an answer. One of the same person that still waits in the ticket goes out at once. */
export const add = Effect.fn("Sendings.add")(function* (
  id: TicketId,
  { seen, ...answer }: StaffReplyInput,
  files: ReadonlyArray<StoredFile>,
) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const actor = yield* Actor;
  const sendsAt = DateTime.addDuration(now, sendsAfter);
  return yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket, adminId) {
      yield* requireTaker(ticket, answer);
      const which = { ticketId: id, adminId };
      const former = yield* take(which);
      if (former !== undefined) yield* send(former);
      const row = { ...which, actor, answer, orderedAt: now, sendsAt };
      yield* writer.insert(ticketSendings).values(row);
      if (Array.isReadonlyArrayNonEmpty(files)) {
        yield* writer.insert(sendingFiles).values(Array.map(files, (file) => ({ ...file, ...which })));
      }
      yield* writer.delete(ticketDrafts).where(and(eq(ticketDrafts.ticketId, id), eq(ticketDrafts.adminId, adminId)));
      return Drafts.sendingOf(ticket, row, files.length);
    }),
    seen,
  );
});

/** Takes an answer back, as a draft. */
export const undo = Effect.fn("Sendings.undo")(function* (id: TicketId) {
  return yield* asStaff(
    id,
    Effect.fnUntraced(function* (_, adminId) {
      const row = yield* take({ ticketId: id, adminId });
      if (row === undefined) return yield* refuse("answer_sent");
      const kept = yield* Drafts.putBack(id, adminId, draftIn(row.answer));
      return yield* asked(Effect.succeed(kept ?? undefined));
    }),
  );
});

/** Has an answer wait as a draft, and says so to whoever takes it for sent. */
const giveBack = Effect.fnUntraced(function* ({ adminId, answer, orderedAt, ticketId }: Row, rule: Rule) {
  yield* Drafts.putBack(ticketId, adminId, draftIn(answer), { rule, since: orderedAt });
  yield* mailAdmin(adminId, { _tag: "StaffAnswerUnsent", ticketId, rule });
});

/** Gives back all that waits in tickets that go into another one, whose messages nobody has read before they answered. */
export const giveUp = Effect.fnUntraced(function* (ids: ReadonlyArray<TicketId>) {
  const writer = yield* Writer;
  const given = yield* writer.delete(ticketSendings).where(inArray(ticketSendings.ticketId, ids)).returning();
  yield* Effect.forEach(given, (row) => giveBack(row, "ticket_changed"), { discard: true });
});

/** Whoever files a ticket while an answer waits has the last word on it: the answer changes nothing of that any more. */
export const follow = Effect.fnUntraced(function* (
  id: TicketId,
  filing: Pick<StaffReplyInput, "assigneeId" | "status">,
) {
  if (Array.isReadonlyArrayEmpty(Struct.keys(filing))) return;
  const writer = yield* Writer;
  const waiting = yield* writer.select().from(ticketSendings).where(eq(ticketSendings.ticketId, id));
  yield* Effect.forEach(
    waiting,
    (row) =>
      writer
        .update(ticketSendings)
        .set({ answer: { ...row.answer, ...filing } })
        .where(isOf(row)),
    { discard: true },
  );
});

const isRefused = Schema.is(Refused);

const settle = (which: { readonly ticketId: TicketId; readonly adminId: AdminId }) =>
  operation(
    Effect.gen(function* () {
      const row = yield* take(which);
      if (row !== undefined) yield* send(row);
    }),
  ).pipe(
    Effect.catch((denial) =>
      operation(
        Effect.gen(function* () {
          const row = yield* take(which);
          if (row !== undefined) yield* giveBack(row, isRefused(denial) ? denial.rule : "ticket_changed");
        }),
      ),
    ),
  );

/** Sends what has waited long enough. */
export const run = Effect.gen(function* () {
  const due = yield* inquiry(
    Effect.gen(function* () {
      const { now } = yield* Office;
      const { read } = yield* Database;
      return yield* read
        .select(Struct.pick(ticketSendings, ["ticketId", "adminId"]))
        .from(ticketSendings)
        .where(lte(ticketSendings.sendsAt, now))
        .orderBy(ticketSendings.sendsAt);
    }),
  );
  yield* Effect.forEach(due, (which) => onItsOwn(settle(which), "An answer was not sent"), { discard: true });
}).pipe(Effect.withSpan("Sendings.run"));
