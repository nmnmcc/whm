/** The statuses that tickets can have: those that wsctl gives by itself, and those that the operator adds. */
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import { Effect } from "effect";

import type { OwnTicketStatusId } from "#domain/Ids";
import type { TicketStatusEdit, TicketStatusId, TicketStatusInput, TicketStatusView } from "#domain/TicketStatus";
import { statusName } from "#localization/Statuses";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Named from "./Named.ts";
import { asked, audit, first, known, Office, officeWording } from "./Operation.ts";

const { ticketPlans, ticketRules, ticketStatuses, tickets } = tables;

/** All of them, in the order of the operator. */
export const list = Database.use(({ read }) =>
  read.query.ticketStatuses.findMany({ orderBy: { position: "asc", id: "asc" } }),
).pipe(Effect.withSpan("TicketStatuses.list"));

/**
 * Notes of the tickets that have just been closed or opened again since when they are over, and answers with that moment.
 * It follows from their statuses, no matter whether a ticket got another one or what its status means has changed.
 */
export const settle = Effect.fn("TicketStatuses.settle")(function* (which?: SQL) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const isOver = inArray(
    tickets.status,
    writer.select({ id: ticketStatuses.id }).from(ticketStatuses).where(eq(ticketStatuses.meaning, "done")),
  );
  return yield* writer
    .update(tickets)
    .set({ closedAt: sql`case when ${isOver} then ${sql.param(now, tickets.closedAt)}::timestamptz end` })
    .where(and(which, sql`(${isOver}) <> (${tickets.closedAt} is not null)`))
    .returning({ closedAt: tickets.closedAt });
});

const saved = Effect.fnUntraced(function* (status: Pick<TicketStatusView, "id" | "name">) {
  yield* audit({ _tag: "RecordSaved", record: "ticketStatus", name: statusName(yield* officeWording, status) });
});

export const add = Effect.fn("TicketStatuses.add")(function* (input: TicketStatusInput) {
  const writer = yield* Writer;
  const status = yield* known(first(writer.insert(ticketStatuses).values(input).returning()));
  yield* saved(status);
  return status.id;
});

/** Changes a status. What the ones that wsctl gives by itself mean stays as wsctl counts on it. */
export const edit = Effect.fn("TicketStatuses.edit")(function* (id: TicketStatusId, input: TicketStatusEdit) {
  const writer = yield* Writer;
  yield* saved(
    yield* asked(first(writer.update(ticketStatuses).set(input).where(eq(ticketStatuses.id, id)).returning())),
  );
  yield* settle();
});

/**
 * Removes a status that the operator has added. Another one takes its place
 * wherever it is named: at tickets, in the rules, in what is planned, and in
 * the conditions of hooks. Without one, nothing may name it any more.
 */
export const remove = Effect.fn("TicketStatuses.remove")(function* (
  id: OwnTicketStatusId,
  { successor }: { readonly successor?: TicketStatusId | undefined },
) {
  const writer = yield* Writer;
  if (successor !== undefined && successor !== id) {
    const instead = { status: successor };
    yield* writer.update(tickets).set(instead).where(eq(tickets.status, id));
    yield* writer.update(ticketPlans).set(instead).where(eq(ticketPlans.status, id));
    yield* writer.update(ticketRules).set(instead).where(eq(ticketRules.status, id));
    yield* Named.replace(id, successor);
    yield* settle();
  }
  const gone = yield* asked(first(writer.delete(ticketStatuses).where(eq(ticketStatuses.id, id)).returning()));
  yield* audit({ _tag: "RecordDeleted", record: "ticketStatus", name: statusName(yield* officeWording, gone) });
});
