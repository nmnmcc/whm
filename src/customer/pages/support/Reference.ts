/** Which ticket a page is about, and how its customer or a guest gets at it. */
import { Redacted, Schema } from "effect";

import type { Sender } from "#components/Form";
import { TicketNumber } from "#domain/Support";

/** A guest has the key of the ticket. A customer has none, and is known by the session. */
export const Reference = Schema.Struct({ number: TicketNumber, key: Schema.optional(Schema.String) });
export type Reference = typeof Reference.Type;

/** What guests show with every call. */
export const shown = (key: string) => ({ query: { key: Redacted.make(key) } });

/** One call for both: the one for customers, or the one for guests with the key. */
export const either = <Args extends object, Sent, R1, R2>(
  forCustomers: Sender<Args, Sent, R1>,
  forGuests: Sender<Args & ReturnType<typeof shown>, Sent, R2>,
): Sender<{ readonly key: string | undefined; readonly args: Args }, Sent, R1 | R2> => ({
  success: forCustomers.success,
  make: ({ args, key }) => (key === undefined ? forCustomers.make(args) : forGuests.make({ ...args, ...shown(key) })),
});
