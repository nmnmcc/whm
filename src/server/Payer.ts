/** The contact to whom the invoices of an account are written, when that contact goes. */
import { eq } from "drizzle-orm";
import { Effect } from "effect";

import type { ContactId } from "#domain/Ids";

import { Writer } from "./database/Database.ts";
import { customers } from "./database/schema/index.ts";
import { Account, auditAccount } from "./Operation.ts";

/**
 * Has invoices written to the customer again if they were written to a contact, and says so in the log. No contact goes
 * without that: the database keeps the one to whom invoices are written.
 */
export const release = Effect.fn("Payer.release")(function* (id: ContactId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  if (customer.payerId !== id) return;
  yield* writer.update(customers).set({ payerId: null }).where(eq(customers.id, customer.id));
  yield* auditAccount({ _tag: "PayerChanged", payer: null });
});
