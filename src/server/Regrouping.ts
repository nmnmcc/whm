/** Putting customers into another group, and what that changes for them. */
import { Array, Effect, Record } from "effect";

import type { Regrouping } from "#domain/Accounts";
import * as Amount from "#domain/Amount";
import { isRecurring, monthsOf } from "#domain/Cycle";
import type { CustomerGroupId, CustomerId } from "#domain/Ids";
import { GroupTerm } from "#domain/Terms";
import { LiveDomainStatus, LiveServiceStatus } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { Database } from "./database/Database.ts";
import { Account, asked, Office } from "./Operation.ts";
import { itemTaxable, ofPayer, payerFrom } from "./Reference.ts";
import * as Taxes from "./Taxes.ts";

type Agreed = { readonly [Term in GroupTerm]: boolean };

/** What holds for a customer only because of the group that they leave. */
const lost = (own: Agreed, from: Agreed | null, to: Agreed | null) =>
  Array.filter(GroupTerm.literals, (term) => from?.[term] === true && !own[term] && to?.[term] !== true);

const groupOf = Effect.fnUntraced(function* (id: CustomerGroupId | null) {
  const { read } = yield* Database;
  return id === null ? null : yield* asked(read.query.customerGroups.findFirst({ where: { id } }));
});

/** Puts the customer into a group, or takes them out of theirs. */
export const move = Effect.fn("Regrouping.move")(function* ({ groupId, keepsTerms }: typeof Regrouping.Type) {
  const { customer } = yield* Account;
  if (keepsTerms) {
    const kept = lost(customer, yield* groupOf(customer.groupId), yield* groupOf(groupId));
    yield* Accounts.agree(Record.fromIterableWith(kept, (term) => [term, true]));
  }
  yield* Accounts.join(groupId);
});

/** What some customers pay in a month for all that renews, now and in another group, and which terms end for them. */
export const foresee = Effect.fn("Regrouping.foresee")(function* (
  ids: ReadonlyArray<CustomerId>,
  groupId: CustomerGroupId | null,
) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const taxation = yield* Taxes.now;
  const group = yield* groupOf(groupId);
  const found = yield* read.query.customers.findMany({
    where: { id: { in: [...ids] } },
    columns: { ...ofPayer.columns, overdueExempt: true, separateInvoices: true, separateLines: true },
    with: {
      ...ofPayer.with,
      group: true,
      services: {
        where: { status: { in: [...LiveServiceStatus.literals] } },
        columns: { custom: true, cycle: true, recurringAmount: true },
        with: { product: { columns: { taxable: true } } },
      },
      domains: {
        where: { status: { in: [...LiveDomainStatus.literals] } },
        columns: { recurringAmount: true, years: true },
      },
    },
  });
  return Array.map(found, ({ domains, services, ...customer }) => {
    const inMonth = ({ due, money }: ReturnType<typeof payerFrom>) =>
      money(
        Amount.sumAll([
          ...Array.flatMap(services, ({ cycle, recurringAmount, ...service }) =>
            isRecurring(cycle)
              ? [Amount.scale(due(recurringAmount, itemTaxable(service)).amount, 1, monthsOf(cycle))]
              : [],
          ),
          ...Array.map(domains, ({ recurringAmount, years }) =>
            Amount.scale(due(recurringAmount, { taxable: settings.taxDomains }).amount, 1, years * 12),
          ),
        ]),
      );
    return {
      id: customer.id,
      before: inMonth(payerFrom(customer, taxation)),
      after: inMonth(payerFrom({ ...customer, group }, taxation)),
      lost: lost(customer, customer.group, group),
    };
  });
});
