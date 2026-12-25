/** What the mails and the files of an account are about, for whoever reads them there. */
import { Array, Effect, Option, Predicate, Record, Struct } from "effect";

import { type CustomerSession, mayAccess } from "#domain/Access";
import { AccountMatter } from "#domain/Matter";
import { needsOfMatter, type OwnMatter } from "#domain/OwnMatter";

import * as Billing from "./Billing.ts";
import { Database } from "./database/Database.ts";
import { Account, accountMoney } from "./Operation.ts";
import { toldStatus } from "./Orders.ts";
import { state as ofProjectState } from "./Projects.ts";
import { sent } from "./Quotes.ts";
import { ofOrder, ofService, serviceName } from "./Reference.ts";
import { state as ofTicketState } from "./Support.ts";

/** Looks up what some things are, if there are any. */
const some = <Id extends string, E, R>(
  named: ReadonlyArray<{ readonly id: Id }>,
  find: (id: { readonly in: Array<Id> }) => Effect.Effect<ReadonlyArray<OwnMatter>, E, R>,
) => {
  const ids = Array.dedupe(Array.map(named, Struct.get("id")));
  return Array.isArrayNonEmpty(ids) ? find({ in: ids }) : Effect.succeed([]);
};

/**
 * Answers how things of the account stand, all of which are known already. Nothing is told of what is somebody else's by
 * now, nor of what whoever reads may not see.
 */
export const standingOf = Effect.fn("OwnMatters.standingOf")(function* (
  matters: ReadonlyArray<AccountMatter | null>,
  session: CustomerSession,
) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const customerId = customer.id;
  const seen = Array.filter(
    Array.filter(matters, Predicate.isNotNull),
    ({ _tag }) => mayAccess(session, needsOfMatter[_tag]) && (_tag !== "Project" || session.hasProjects),
  );
  const found = [
    ...(yield* some(Array.filter(seen, AccountMatter.guards.Invoice), (id) =>
      Effect.flatMap(
        read.query.invoices.findMany({
          where: { id, customerId, ...Billing.issued },
          columns: { id: true, number: true, status: true, total: true },
        }),
        Effect.forEach(({ total, ...invoice }) =>
          Effect.map(accountMoney(total), (money) => ({ _tag: "Invoice", ...invoice, total: money }) as const),
        ),
      ),
    )),
    ...(yield* some(Array.filter(seen, AccountMatter.guards.Order), (id) =>
      Effect.map(
        read.query.orders.findMany({
          where: { id, customerId },
          columns: { ...ofOrder.columns, status: true },
        }),
        Array.map((order) => ({ _tag: "Order", ...order, status: toldStatus(order) }) as const),
      ),
    )),
    ...(yield* some(Array.filter(seen, AccountMatter.guards.Quote), (id) =>
      Effect.map(
        read.query.quotes.findMany({
          where: { id, customerId, stage: { in: sent } },
          columns: { id: true, number: true, stage: true },
        }),
        Array.map((quote) => ({ _tag: "Quote", ...quote }) as const),
      ),
    )),
    ...(yield* some(Array.filter(seen, AccountMatter.guards.Service), (id) =>
      Effect.map(
        read.query.services.findMany({
          ...ofService,
          where: { id, customerId },
          columns: { ...ofService.columns, status: true },
        }),
        Array.map((service) => ({ _tag: "Service", ...serviceName(service), status: service.status }) as const),
      ),
    )),
    ...(yield* some(Array.filter(seen, AccountMatter.guards.Domain), (id) =>
      Effect.map(
        read.query.domains.findMany({
          where: { id, customerId },
          columns: { id: true, name: true, status: true },
        }),
        Array.map((domain) => ({ _tag: "Domain", ...domain }) as const),
      ),
    )),
    ...(yield* some(Array.filter(seen, AccountMatter.guards.Ticket), (id) =>
      Effect.map(
        read.query.tickets.findMany({
          where: { id, customerId },
          columns: { id: true, number: true, subject: true },
          with: { state: ofTicketState },
        }),
        Array.map(
          ({ id: own, number, state, subject }) =>
            ({ _tag: "Ticket", id: own, number, subject, status: state }) as const,
        ),
      ),
    )),
    ...(yield* some(Array.filter(seen, AccountMatter.guards.Project), (id) =>
      Effect.map(
        read.query.projects.findMany({
          where: { id, customerId },
          columns: { id: true, title: true },
          with: { state: ofProjectState },
        }),
        Array.map(({ id: own, state, title }) => ({ _tag: "Project", id: own, title, status: state }) as const),
      ),
    )),
  ];
  const known = Record.fromIterableWith(found, (matter) => [matter.id, matter]);
  return (matter: AccountMatter | null): OwnMatter | null =>
    matter === null ? null : Option.getOrNull(Record.get(known, matter.id));
});
