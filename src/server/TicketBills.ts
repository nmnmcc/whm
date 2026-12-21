/** What staff bill a customer for while they answer one of its tickets. It becomes a billable item like any other. */
import { Effect } from "effect";

import type { TicketBill } from "#domain/Billables";
import type { TicketId } from "#domain/Ids";

import { refuse } from "./Ledger.ts";
import { accountMoney, withAccount } from "./Operation.ts";
import * as Renewals from "./Renewals.ts";
import { asStaff, latestEvent, record, referenceOf } from "./Support.ts";

/** Answers what has happened last to the ticket, which the bill is now. */
export const bill = Effect.fn("TicketBills.bill")(function* (
  id: TicketId,
  { amount, description, invoicing, taxable }: TicketBill,
) {
  return yield* asStaff(
    id,
    Effect.fnUntraced(function* (ticket) {
      const { customerId } = ticket;
      if (customerId === null) return yield* refuse("ticket_without_customer");
      yield* withAccount(customerId)(
        Effect.gen(function* () {
          yield* Renewals.charge([{ description, worth: { _tag: "Fixed", amount }, taxable }], invoicing);
          yield* record(
            ticket,
            { _tag: "TicketBilled", ...referenceOf(ticket), description, amount: yield* accountMoney(amount) },
            { customerId },
          );
        }),
      );
      return yield* latestEvent(id);
    }),
  );
});
