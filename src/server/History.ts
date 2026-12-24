/** What customers read of what happened to something that they have. */
import { sql } from "drizzle-orm";
import { Array, Effect, Schema } from "effect";

import { type CustomerSession, mayAccess } from "#domain/Access";
import { HistoryEntry, HistoryKind, type HistoryOfOwn, needsOfHistory } from "#domain/History";
import { OrderId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";

import { Database } from "./database/Database.ts";
import { after, naming } from "./database/Search.ts";
import { Account } from "./Operation.ts";

const isTold = Schema.is(HistoryEntry.fields.activity);

/** What happened to a record of the account, the latest first, as far as whoever asks may see it. */
export const of = Effect.fn("History.of")(function* (
  session: CustomerSession,
  { about, before, kind: only }: HistoryOfOwn,
) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const kinds = Array.filter(only === undefined ? HistoryKind.literals : [only], (kind) =>
    mayAccess(session, needsOfHistory[kind]),
  );
  // The invoice of an order is part of what happens to it.
  const order = yield* read.query.orders.findFirst({
    where: { id: OrderId.make(about), customerId: customer.id },
    columns: { invoiceId: true },
  });
  const all = Array.fromNullishOr(order?.invoiceId);
  const found = yield* read.query.activities.findMany({
    where: {
      id: after(before),
      customerId: customer.id,
      RAW: ({ activity, names }) =>
        sql`${naming(names, [about, ...all])} and ${activity} ->> '_tag' = any(${sql.param([...kinds])}::text[])`,
    },
    columns: { id: true, actor: true, activity: true, createdAt: true },
    with: { user: { columns: { name: true } } },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.flatMap(found, ({ activity, actor: kind, createdAt, id, user }): ReadonlyArray<HistoryEntry> =>
      isTold(activity) ? [{ id, by: { kind, name: user?.name ?? null }, activity, createdAt }] : [],
    ),
  );
});
