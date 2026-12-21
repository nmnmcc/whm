/** The statuses that tickets can have: those that wsctl gives by itself, and those that the operator adds. */
import { eq } from "drizzle-orm";
import { Array, Effect } from "effect";

import type { OwnTicketStatusId } from "#domain/Ids";
import type { TicketStatusEdit, TicketStatusId, TicketStatusInput, TicketStatusView } from "#domain/TicketStatus";
import { statusName } from "#localization/Statuses";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Named from "./hooks/Named.ts";
import { asked, audit, first, known, officeWording } from "./Operation.ts";

const { ticketPlans, ticketRules, ticketRuleStatuses, ticketStatuses, tickets } = tables;

/** All of them, in the order of the operator. */
export const list = Database.use(({ read }) =>
  read.query.ticketStatuses.findMany({ orderBy: { position: "asc", id: "asc" } }),
).pipe(Effect.withSpan("TicketStatuses.list"));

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
    const about = yield* writer
      .delete(ticketRuleStatuses)
      .where(eq(ticketRuleStatuses.status, id))
      .returning({ ruleId: ticketRuleStatuses.ruleId });
    if (Array.isReadonlyArrayNonEmpty(about)) {
      yield* writer
        .insert(ticketRuleStatuses)
        .values(Array.map(about, ({ ruleId }) => ({ ruleId, ...instead })))
        .onConflictDoNothing();
    }
    yield* Named.replace("ticketStatuses", id, successor);
  }
  const gone = yield* asked(first(writer.delete(ticketStatuses).where(eq(ticketStatuses.id, id)).returning()));
  yield* audit({ _tag: "RecordDeleted", record: "ticketStatus", name: statusName(yield* officeWording, gone) });
});
