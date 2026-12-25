/** What it would mean for the taxes of an account if its customer were somewhere else, before they say so. */
import { Array, Effect, Struct } from "effect";

import { type CustomerSession, mayAccess } from "#domain/Access";
import type { Residence, TaxComparison } from "#domain/Residence";

import { Account, accountMoney } from "./Operation.ts";
import * as Outlook from "./Outlook.ts";
import { verifyArea } from "./Places.ts";
import * as Pricing from "./Pricing.ts";

/** Compares the taxes of the account with those that it would have there. */
export const compare = Effect.fn("Residence.compare")(function* (
  session: CustomerSession,
  { area = "", country, taxId = "" }: Residence,
) {
  const { customer } = yield* Account;
  const address = yield* verifyArea({ country, area });
  const taxing = Effect.fnUntraced(function* (who: typeof customer) {
    const buyer = yield* Pricing.buyerOf(who);
    const { tax1, tax2 } = buyer.taxes;
    const { taxes, total } = yield* Outlook.monthFor(buyer);
    return {
      levels: Array.filter([tax1, tax2], ({ name }) => Array.isReadonlyArrayNonEmpty(Struct.keys(name))),
      month: mayAccess(session, "billing")
        ? { taxes: yield* accountMoney(taxes), total: yield* accountMoney(total) }
        : null,
    };
  });
  return {
    before: yield* taxing(customer),
    after: yield* taxing({ ...customer, address, taxId }),
    nextInvoiceOn: yield* Outlook.nextInvoiceOn,
  } satisfies TaxComparison;
});
