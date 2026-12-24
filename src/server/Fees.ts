/** What tickets say of the paid work that staff have proposed in them. */
import { Array, Effect, Struct } from "effect";

import { costOf } from "#domain/Billables";
import * as CalendarDate from "#domain/CalendarDate";
import type { FeeEntry, FeeStanding } from "#domain/Fees";
import type { TicketId } from "#domain/Ids";
import * as Tax from "#domain/Tax";

import { Database } from "./database/Database.ts";
import type { ticketFees } from "./database/schema/index.ts";
import { Office } from "./Operation.ts";
import * as Taxes from "./Taxes.ts";

export type Fee = typeof ticketFees.$inferSelect;

export const lineOf = ({ taxable, terms }: Pick<Fee, "taxable" | "terms">): Tax.Line => ({
  amount: costOf(terms),
  taxable,
});

/** What was proposed too long ago has expired, unless it was answered in time. */
export const standingOf = (
  { state, validUntil }: Pick<Fee, "state" | "validUntil">,
  today: CalendarDate.CalendarDate,
): FeeStanding => (state === "offered" && CalendarDate.isBefore(validUntil, today) ? "expired" : state);

/** Those of a ticket, the oldest first. */
export const entries = Effect.fn("Fees.entries")(function* (ticketId: TicketId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const found = yield* read.query.ticketFees.findMany({
    where: { ticketId },
    with: {
      proposer: { columns: { name: true } },
      ticket: {
        columns: { id: true },
        with: { customer: { with: { money: { columns: { code: true, decimals: true } } } } },
      },
    },
    orderBy: { id: "asc" },
  });
  const known = Array.flatMap(found, ({ ticket: { customer }, ...fee }) =>
    customer === null ? [] : [{ ...fee, customer }],
  );
  return yield* Effect.forEach(
    known,
    Effect.fnUntraced(function* ({ customer, proposer, ...fee }) {
      const { taxes } = yield* Taxes.ofAccount(customer);
      return {
        ...Struct.pick(fee, ["id", "description", "validUntil"]),
        total: { amount: Tax.compute(taxes, [lineOf(fee)]).total, currency: customer.money },
        standing: standingOf(fee, today),
        proposer: proposer?.name ?? null,
      } satisfies FeeEntry;
    }),
  );
});
