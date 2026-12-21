/** What holds for a customer, whether the account itself says so or its group. */
import { Effect, Predicate } from "effect";

import * as Rate from "#domain/Rate";

import { Database } from "./database/Database.ts";
import type { customers } from "./database/schema/index.ts";
import { known } from "./Operation.ts";

type Account = Pick<typeof customers.$inferSelect, "groupId" | "overdueExempt" | "separateInvoices" | "separateLines">;

export const termsOf = Effect.fn("Terms.termsOf")(function* ({ groupId, ...own }: Account) {
  const { read } = yield* Database;
  const { overdueExempt, separateInvoices, separateLines } = own;
  if (Predicate.isNull(groupId)) return { discount: Rate.zero, overdueExempt, separateInvoices, separateLines };
  const group = yield* known(read.query.customerGroups.findFirst({ where: { id: groupId } }));
  return {
    discount: group.discount,
    overdueExempt: overdueExempt || group.overdueExempt,
    separateInvoices: separateInvoices || group.separateInvoices,
    separateLines: separateLines || group.separateLines,
  };
});
