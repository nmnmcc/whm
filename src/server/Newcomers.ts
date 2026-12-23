/** Orders of people who have nothing running yet. The operator may want to look at them before anything is set up. */
import { Effect, Predicate } from "effect";

import type { OrderId } from "#domain/Ids";
import { LiveDomainStatus, LiveServiceStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import { Account, known, Office } from "./Operation.ts";

/** Whether what was ordered waits until staff accept the order, whatever was paid for it. */
export const awaitsStaff = Effect.fn("Newcomers.awaitsStaff")(function* (orderId: OrderId | null) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  if (!settings.checkNewCustomers || Predicate.isNull(orderId)) return false;
  const order = yield* known(read.query.orders.findFirst({ where: { id: orderId }, columns: { status: true } }));
  if (order.status !== "pending") return false;
  // A person can have several accounts, and is known in all of them once something runs in one.
  const trusted = yield* read.query.customers.findFirst({
    where: {
      ownerId: customer.ownerId,
      OR: [
        { services: { status: { in: [...LiveServiceStatus.literals] } } },
        { domains: { status: { in: [...LiveDomainStatus.literals] } } },
      ],
    },
    columns: { id: true },
  });
  return trusted === undefined;
});
