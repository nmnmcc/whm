/** What holds for a customer, whether the account itself says so or its group. */
import { Effect, Predicate } from "effect";

import * as Rate from "#domain/Rate";

import { Database } from "./database/Database.ts";
import type { customers } from "./database/schema/index.ts";
import { known } from "./Operation.ts";

type Account = Pick<typeof customers.$inferSelect, "groupId" | "overdueExempt" | "separateInvoices">;

export const termsOf = Effect.fn("Terms.termsOf")(function* ({ groupId, overdueExempt, separateInvoices }: Account) {
  const { read } = yield* Database;
  if (Predicate.isNull(groupId)) return { discount: Rate.zero, overdueExempt, separateInvoices };
  const group = yield* known(read.query.customerGroups.findFirst({ where: { id: groupId } }));
  return {
    discount: group.discount,
    overdueExempt: overdueExempt || group.overdueExempt,
    separateInvoices: separateInvoices || group.separateInvoices,
  };
});
