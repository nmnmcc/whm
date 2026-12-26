/** Whether an account is in use. */
import { eq } from "drizzle-orm";
import { Effect } from "effect";

import { Writer } from "./database/Database.ts";
import { customers } from "./database/schema/index.ts";
import { Account, auditAccount } from "./Operation.ts";

/**
 * Opens an account again, or marks one that is open as no longer in use. With one that has closed, the day goes on which
 * it was to be erased.
 */
export const mark = Effect.fn("Standing.mark")(function* (status: "active" | "inactive") {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* writer
    .update(customers)
    .set({ status, closing: customer.status === "closed" ? null : customer.closing })
    .where(eq(customers.id, customer.id));
  yield* auditAccount({ _tag: "AccountMarked", status });
});
