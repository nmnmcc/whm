/** Where orders are: the status of each, or what is missing although it was accepted. */
import { eq, inArray, sql } from "drizzle-orm";
import { Array, Effect, Struct } from "effect";

import type { OrderId } from "#domain/Ids";
import { type OrderState, paymentIn, type PaymentState } from "#domain/Orders";
import { InvoiceStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { isRegistration, isSetup } from "./Failures.ts";
import { first, known } from "./Operation.ts";

const { domains, failures, invoices, orders, services } = tables;

/** Whether something in an order was to be set up, and could not be. Nobody has tried it again or done without it since. */
const unmade = sql`(exists (
  select from ${services} join ${failures} on ${isSetup(failures, services.id)}
  where ${services.orderId} = ${orders.id} and ${services.status} = 'pending'
) or exists (
  select from ${domains} join ${failures} on ${isRegistration(failures, domains.id)}
  where ${domains.orderId} = ${orders.id} and ${domains.status} in ('pending', 'pending_registration', 'pending_transfer')
))`;

/** What the status of an invoice has to be, for each answer to whether its order is paid. */
export const paidAs = (payment: PaymentState) =>
  inArray(
    invoices.status,
    Array.filter(InvoiceStatus.literals, (status) => paymentIn[status] === payment),
  );

/** Where an order is. What a filter finds is what the list says. */
export const stateNow = sql<OrderState>`case
  when ${orders.status} <> 'active' then ${orders.status}::text
  when ${unmade} then 'failed'
  when ${paidAs("unpaid")} then 'unpaid'
  else 'active'
end`;

/** The same of a single one. */
export const stateOf = Effect.fn("OrderStates.stateOf")(function* (id: OrderId) {
  const { read } = yield* Database;
  return yield* known(
    first(
      read
        .select({ state: stateNow })
        .from(orders)
        .leftJoin(invoices, eq(invoices.id, orders.invoiceId))
        .where(eq(orders.id, id)),
    ),
  ).pipe(Effect.map(Struct.get("state")));
});
