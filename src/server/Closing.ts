/**
 * How owners close their account themselves: once nothing runs in it and nobody owes anybody anything. Staff close one at
 * any time.
 */
import { Array, Effect, Predicate, Struct } from "effect";

import { type ClosingView, obstacleOf } from "#domain/Closing";
import { OpenDomainStatus, OpenServiceStatus } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { Database } from "./database/Database.ts";
import * as Erasure from "./Erasure.ts";
import { mailCustomer } from "./Jobs.ts";
import { balanceOf, refuse } from "./Ledger.ts";
import { requireProvenActor } from "./Logins.ts";
import { Account, accountMoney } from "./Operation.ts";
import { ofProduct, serviceName } from "./Reference.ts";

/** What has to be over before the account can be closed, and what follows from it. */
export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { id: customerId } = customer;
  const services = yield* read.query.services.findMany({
    where: { customerId, status: { in: [...OpenServiceStatus.literals] } },
    with: { product: ofProduct, cancelRequests: { where: { done: false }, columns: { endsOn: true } } },
    orderBy: { id: "asc" },
  });
  const domains = yield* read.query.domains.findMany({
    where: { customerId, status: { in: [...OpenDomainStatus.literals] } },
    columns: { id: true, name: true, autoRenew: true, nextDue: true },
    orderBy: { name: "asc" },
  });
  const invoices = yield* read.query.invoices.findMany({
    where: { customerId, status: { in: ["draft", "unpaid"] } },
    orderBy: { id: "asc" },
  });
  const payout = yield* read.query.payoutRequests.findFirst({
    where: { customerId, ...Erasure.isWaiting },
    columns: { id: true },
  });
  const dispute = yield* read.query.disputes.findFirst({
    where: { customerId, ...Erasure.isDisputed },
    columns: { id: true },
  });
  return {
    // An add-on ends together with its service.
    services: Array.flatMap(services, ({ cancelRequests, ...service }) =>
      Array.some(services, ({ id }) => id === service.parentId)
        ? []
        : [{ ...serviceName(service), endsOn: cancelRequests[0]?.endsOn ?? null }],
    ),
    domains: Array.map(domains, ({ autoRenew, id, name, nextDue }) => ({
      id,
      name,
      endsOn: autoRenew ? null : nextDue,
    })),
    orders: yield* read.query.orders.findMany({
      where: { customerId, status: "pending" },
      columns: { id: true, number: true },
      orderBy: { id: "asc" },
    }),
    invoices: yield* Effect.forEach(invoices, (invoice) =>
      Effect.map(accountMoney(balanceOf(invoice)), (balance) => ({
        ...Struct.pick(invoice, ["id", "number", "status"]),
        balance,
      })),
    ),
    credit: yield* accountMoney(customer.credit),
    hasPayout: Predicate.isNotUndefined(payout),
    hasDispute: Predicate.isNotUndefined(dispute),
    members: yield* Accounts.memberCount,
  } satisfies ClosingView;
}).pipe(Effect.withSpan("Closing.view"));

/** Closes the account, and tells whoever owns it. */
export const close = Effect.gen(function* () {
  yield* requireProvenActor;
  const { customer } = yield* Account;
  const obstacle = obstacleOf(yield* view);
  if (Predicate.isNotNull(obstacle)) return yield* refuse(obstacle);
  yield* mailCustomer(customer.id, { _tag: "AccountClosed", customerId: customer.id });
  return yield* Erasure.close();
}).pipe(Effect.withSpan("Closing.close"));
