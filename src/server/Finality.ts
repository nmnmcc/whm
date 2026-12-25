/**
 * The end of a merger. For some days two accounts that have become one can be split again. Then, or as soon as one of them
 * goes, they are one for good: the credit of both is that of one, and whoever keeps something elsewhere hears of it.
 */
import { and, eq, getTableName, inArray, sql } from "drizzle-orm";
import { Effect } from "effect";

import type { UserId } from "#domain/Ids";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { together } from "./Holders.ts";
import * as Invoices from "./Invoices.ts";
import * as Ledger from "./Ledger.ts";
import * as Mergers from "./Mergers.ts";
import { Account, Office, withAccount } from "./Operation.ts";

const { customers, mergerRecords, mergers } = tables;

/** Pays the open invoices with the credit, the one that is due first before all others, if new ones are paid so too. */
const payOpen = Effect.gen(function* () {
  if (!(yield* Invoices.appliesCredit)) return;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const open = yield* writer.query.invoices.findMany({
    where: { customerId: customer.id, status: "unpaid" },
    with: Ledger.withLines,
    orderBy: { dueOn: "asc", id: "asc" },
  });
  yield* Effect.forEach(open, (invoice) => Invoices.payFromCredit(invoice), { discard: true });
});

/** The accounts of which the last day on which they can be split is over. */
export const due = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  return yield* read.query.mergers.findMany({
    columns: { customerId: true },
    where: { until: { lt: today } },
    orderBy: { id: "asc" },
  });
});

/** Makes the account one for good with what it has taken in, if there is something. */
export const finish = Effect.fn("Finality.finish")(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const merger = yield* Mergers.openOf(customer.id);
  if (merger === undefined) return;
  const { formerId, id } = merger;
  yield* writer.select({ shown: sql`true` }).from(sql`show_former(${id})`);
  yield* together((holder) => holder.merge(formerId, customer.id));
  // What a plugin has left of the other one in its tables follows by itself.
  yield* writer.select({ moved: sql`true` }).from(sql`move_account(${formerId}, ${customer.id})`);
  yield* writer.delete(customers).where(eq(customers.id, formerId));
  const { affiliates, affiliateVisits } = tables;
  const { affiliateId, month, visitors } = affiliateVisits;
  yield* writer
    .insert(affiliateVisits)
    .select(
      writer
        .select({
          affiliateId: sql`${affiliates.id}`.as("affiliate_id"),
          month: sql`(${mergerRecords.row} ->> 'month')::date`.as("month"),
          visitors: sql`(${mergerRecords.row} ->> 'visitors')::bigint`.as("visitors"),
        })
        .from(mergerRecords)
        .innerJoin(affiliates, eq(affiliates.customerId, customer.id))
        .where(and(eq(mergerRecords.mergerId, id), eq(mergerRecords.holder, getTableName(affiliateVisits)))),
    )
    .onConflictDoUpdate({ target: [affiliateId, month], set: { visitors: sql`${visitors} + excluded.visitors` } });
  yield* writer.delete(mergers).where(eq(mergers.id, id));
  yield* payOpen;
});

/** Does so for every account that has taken in one of some people who go: nobody could have that again. */
export const finishOf = Effect.fnUntraced(function* (owners: ReadonlyArray<UserId>) {
  const writer = yield* Writer;
  const found = yield* writer
    .select({ customerId: mergers.customerId })
    .from(mergers)
    .where(inArray(mergers.ownerId, [...owners]))
    .orderBy(mergers.customerId);
  yield* Effect.forEach(found, ({ customerId }) => withAccount(customerId)(finish()), { discard: true });
});
