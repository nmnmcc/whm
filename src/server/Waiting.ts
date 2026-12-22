/**
 * What waits for someone in an account: what there is to pay, to answer and
 * to decide. Each part is empty for whoever may not do anything about it.
 */
import { Array, Effect, Option, pipe } from "effect";

import { type CustomerSession, mayAccess } from "#domain/Access";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { hasEnded } from "#domain/Payments";
import type { ContactPermission } from "#domain/Vocabulary";
import { someOf } from "#domain/Waiting";

import * as Billing from "./Billing.ts";
import * as Domains from "./Domains.ts";
import * as Ledger from "./Ledger.ts";
import { accountMoney, Office } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import * as Quotes from "./Quotes.ts";
import * as Support from "./Support.ts";

/** How many days ahead someone is told of a domain that ends. */
const daysBefore = 30;

const payment = Effect.gen(function* () {
  const { today } = yield* Office;
  const invoices = yield* Billing.payable;
  if (!Array.isReadonlyArrayNonEmpty(invoices)) return null;
  const sumOf = (some: typeof invoices | ReadonlyArray<(typeof invoices)[number]>) =>
    accountMoney(Amount.sumAll(Array.map(some, Ledger.balanceOf)));
  const late = Array.filter(invoices, ({ dueOn }) => CalendarDate.isBefore(dueOn, today));
  const { count, first } = someOf(invoices);
  return {
    balance: yield* sumOf(invoices),
    overdue: Array.isReadonlyArrayNonEmpty(late)
      ? { balance: yield* sumOf(late), since: CalendarDate.addDays(late[0].dueOn, 1) }
      : null,
    invoices: {
      count,
      first: yield* Effect.forEach(first, (invoice) =>
        Effect.map(accountMoney(Ledger.balanceOf(invoice)), (balance) => ({ ...invoice, balance })),
      ),
    },
  };
});

const ending = Effect.flatMap(Office, ({ today }) => Domains.ending(CalendarDate.addDays(today, daysBefore)));

/** Only the one that is charged by itself is missed when it has ended. */
const ended = Effect.gen(function* () {
  const { today } = yield* Office;
  return pipe(
    Array.head(yield* Payments.methods),
    Option.filter((method) => method.isUsable && hasEnded(method, today)),
    Option.getOrNull,
  );
});

export const view = Effect.fn("Waiting.view")(function* (session: CustomerSession) {
  const permitted = <A, B, E, R>(needed: ContactPermission, asked: Effect.Effect<A, E, R>, none: B) =>
    mayAccess(session, needed) ? asked : Effect.succeed(none);
  return {
    payment: yield* permitted("billing", payment, null),
    domains: someOf(yield* permitted("domains", ending, [])),
    tickets: someOf(yield* permitted("support", Support.awaitingCustomer, [])),
    quotes: someOf(yield* permitted("quotes", Quotes.undecided, [])),
    payMethod: yield* permitted("billing", ended, null),
  };
});
