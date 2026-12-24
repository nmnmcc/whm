/** What was charged to the payment methods of an account, as its customer sees it. */
import { sql, type SQLWrapper } from "drizzle-orm";
import { Array, Effect, Order, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { pageOf, size } from "#domain/Page";
import type { OwnCharge, OwnChargeFilter } from "#domain/Payments";

import { Database } from "./database/Database.ts";
import { Account, accountMoney } from "./Operation.ts";

const latest = Order.mapInput(Order.flip(Order.String), ({ id }: OwnCharge) => id);

/**
 * The payments that came from a payment method that is known, and the charges that were declined, the latest first. Both
 * have IDs that follow the time, by which they are put together.
 */
export const list = Effect.fn("OwnCharges.list")(function* ({ before }: OwnChargeFilter) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const isBefore = (id: SQLWrapper) => (before === undefined ? sql`true` : sql`${id} < ${before}`);
  const paid = yield* read.query.transactions.findMany({
    columns: { id: true, gateway: true, method: true, amount: true, createdAt: true },
    where: {
      customerId: customer.id,
      amount: { gt: Amount.zero },
      method: { ne: "" },
      isStruck: false,
      RAW: ({ id }) => isBefore(id),
    },
    with: { allocations: { columns: {}, with: { invoice: { columns: { id: true, number: true } } } } },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  const declined = yield* read.query.activities.findMany({
    columns: { id: true, activity: true, createdAt: true },
    where: {
      customerId: customer.id,
      RAW: ({ activity, id }) => sql`${activity} ->> '_tag' = 'ChargeFailed' and ${isBefore(id)}`,
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  const failed = Array.flatMap(declined, ({ activity, createdAt, id }) =>
    activity._tag === "ChargeFailed" && activity.method !== "" ? [{ ...activity, createdAt, id }] : [],
  );
  const open = yield* read.query.invoices.findMany({
    columns: { id: true },
    where: {
      customerId: customer.id,
      status: "unpaid",
      id: { in: Array.map(failed, ({ invoiceId }) => invoiceId) },
    },
  });
  const charges: ReadonlyArray<OwnCharge> = [
    ...(yield* Effect.forEach(
      paid,
      Effect.fnUntraced(function* ({ allocations, amount, createdAt: at, ...payment }) {
        return {
          ...payment,
          at,
          amount: yield* accountMoney(amount),
          invoices: Array.map(allocations, ({ invoice: { id, number } }) => ({ id, number: number ?? "" })),
          status: "paid" as const,
          isOwed: false,
        };
      }),
    )),
    ...Array.map(failed, ({ createdAt: at, invoice: number, invoiceId, ...charge }) => ({
      ...Struct.pick(charge, ["id", "gateway", "method", "amount"]),
      at,
      invoices: [{ id: invoiceId, number }],
      status: "declined" as const,
      isOwed: Array.some(open, ({ id }) => id === invoiceId),
    })),
  ];
  return pageOf(Array.take(Array.sort(charges, latest), size + 1));
});
