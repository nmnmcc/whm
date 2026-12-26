/**
 * How staff end an account: on which day it closes, and on which the data of its customer is erased. What runs in it gets
 * an end by that, on servers and at registrars too, so the account closes only once the last of it is over. The daily
 * work does both on their days, and until then staff can think better of it.
 */
import { and, count, eq, ne, sql } from "drizzle-orm";
import { Array, Effect, Number, Predicate, String, Struct } from "effect";

import type { AccountErasure } from "#domain/Accounts";
import * as CalendarDate from "#domain/CalendarDate";
import type { Closure, ClosureView, ErasureDay, ErasureView } from "#domain/Closing";
import type { CustomerId } from "#domain/Ids";
import {
  ComingDomainStatus,
  isLiveDomain,
  isLiveService,
  LiveDomainStatus,
  LiveServiceStatus,
  OpenDomainStatus,
  OpenServiceStatus,
} from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import * as Backups from "./Backups.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as Endings from "./Endings.ts";
import * as Erasure from "./Erasure.ts";
import { mailCustomer } from "./Jobs.ts";
import { balanceOf, refuse } from "./Ledger.ts";
import { Account, accountMoney, asked, auditAccount, Office } from "./Operation.ts";
import { ofProduct, serviceName } from "./Reference.ts";
import * as Sight from "./Sight.ts";
import { permitted, requireOwn } from "./Staff.ts";

const { customers } = tables;

/** The services of the account that go on, without their add-ons, which end with them, and its domains. */
const holdings = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const customerId = customer.id;
  const services = yield* read.query.services.findMany({
    where: { customerId, status: { in: [...OpenServiceStatus.literals] } },
    with: { product: ofProduct, cancelRequests: { where: { done: false } } },
    orderBy: { id: "asc" },
  });
  const domains = yield* read.query.domains.findMany({
    where: { customerId, status: { in: [...OpenDomainStatus.literals] } },
    columns: { id: true, name: true, status: true, autoRenew: true, expiresOn: true },
    orderBy: { name: "asc" },
  });
  return {
    services: Array.map(
      Array.filter(services, ({ parentId }) => !Array.some(services, ({ id }) => id === parentId)),
      ({ cancelRequests: [request = null], ...service }) => ({
        ...service,
        request,
        isEnding: request !== null,
        until: request === null ? service.nextDue : request.endsOn,
      }),
    ),
    domains: Array.map(domains, ({ autoRenew, expiresOn, ...domain }) => ({
      ...domain,
      isEnding: !autoRenew,
      until: expiresOn,
    })),
  };
});

type Holdings = Effect.Success<typeof holdings>;

/** Whether a domain still works for its customer after a day. One that has expired only waits for its registry. */
const isUsed = ({ status, until }: Holdings["domains"][number], day: CalendarDate.CalendarDate) =>
  isLiveDomain(status) ? until === null || until > day : status !== "pending";

/** The first day on which nothing runs in an account any more if nothing in it is renewed. */
const firstDayOf = ({ domains, services }: Holdings, today: CalendarDate.CalendarDate) => {
  const running = [
    ...Array.filter(services, ({ status }) => isLiveService(status)),
    ...Array.filter(domains, (domain) => isUsed(domain, today)),
  ];
  // What ends today is only over once its server has done so.
  return Array.isReadonlyArrayEmpty(running)
    ? today
    : Array.reduce(running, CalendarDate.addDays(today, 1), (day, { until }) => CalendarDate.max(day, until ?? day));
};

/** What is still open in the account, for whoever is to close it. */
export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const may = yield* permitted;
  const customerId = customer.id;
  const found = yield* holdings;
  const invoices = yield* read.query.invoices.findMany({
    where: { customerId, status: { in: ["draft", "unpaid"] } },
    orderBy: { id: "asc" },
  });
  const disputes = yield* read.query.disputes.findMany({
    where: { customerId, ...Erasure.isDisputed },
    columns: { id: true, amount: true, dueBy: true, state: true },
    orderBy: { id: "asc" },
  });
  const payout = yield* read.query.payoutRequests.findFirst({
    where: { customerId, ...Erasure.isWaiting },
    columns: { id: true },
  });
  const { tickets, ticketStatuses } = tables;
  const [waiting] = yield* read
    .select({ rows: count() })
    .from(tickets)
    .innerJoin(ticketStatuses, eq(ticketStatuses.id, tickets.status))
    .where(and(eq(tickets.customerId, customerId), ne(ticketStatuses.meaning, "done"), yield* Sight.ticketsSeen));
  return {
    firstDay: firstDayOf(found, today),
    services: Array.map(found.services, (service) => ({
      ...serviceName(service),
      ...Struct.pick(service, ["status", "until", "isEnding"]),
    })),
    domains: found.domains,
    orders: yield* read.query.orders.findMany({
      where: { customerId, status: "pending" },
      columns: { id: true, number: true },
      orderBy: { id: "asc" },
    }),
    ...(may("billing")
      ? {
          money: {
            invoices: yield* Effect.forEach(invoices, (invoice) =>
              Effect.map(accountMoney(balanceOf(invoice)), (balance) => ({
                ...Struct.pick(invoice, ["id", "number", "status", "dueOn"]),
                balance,
              })),
            ),
            disputes: yield* Effect.forEach(disputes, (dispute) =>
              Effect.map(accountMoney(dispute.amount), (amount) => ({ ...dispute, amount })),
            ),
            hasPayout: Predicate.isNotUndefined(payout),
          },
        }
      : {}),
    ...(may("support") ? { tickets: waiting?.rows ?? 0 } : {}),
    requests: Array.flatMap(found.services, ({ request, ...service }) =>
      request === null || String.isEmpty(request.reason)
        ? []
        : [{ id: request.id, service: serviceName(service), reason: request.reason, at: request.createdAt }],
    ),
    members: yield* Accounts.memberCount,
  } satisfies ClosureView;
}).pipe(Effect.withSpan("Closure.view"));

/**
 * Has the account close on a day, or at once if nothing runs in it and that day is today. Whatever would go on by itself
 * ends when what is paid for it ends. Who decides that anew only changes the days.
 */
export const plan = Effect.fn("Closure.plan")(function* (closure: Closure) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  if (customer.status === "closed") return yield* refuse("account_closed");
  const found = yield* holdings;
  const firstDay = firstDayOf(found, today);
  if (closure.closesOn < firstDay) return yield* refuse("closing_too_early");
  // Whoever may close accounts, and no more, erases nobody by that and ends nothing that would go on.
  if (closure.erasesOn !== null && closure.erasesOn !== customer.closing?.erasesOn) {
    yield* requireOwn(["customers.delete"]);
  }
  if (firstDay === today && closure.closesOn === today) return yield* Erasure.close(closure);
  const endless = Array.filter(found.services, ({ isEnding, status }) => !isEnding && isLiveService(status));
  const renewing = Array.filter(found.domains, ({ isEnding }) => !isEnding);
  if (Array.length(endless) + Array.length(renewing) > 0) yield* requireOwn(["services.change"]);
  yield* Effect.forEach(
    endless,
    ({ id, until }) =>
      Endings.decide(id, {
        cause: closure.cause,
        endsOn: CalendarDate.max(until ?? closure.closesOn, today),
        reason: "",
        // The mail about the account tells of all of it.
        isMailed: false,
        isRefunded: false,
        stopDomain: false,
      }),
    { discard: true },
  );
  yield* Effect.forEach(renewing, ({ id }) => Domains.setAutoRenew(id, false), { discard: true });
  yield* writer.update(customers).set({ closing: closure }).where(eq(customers.id, customer.id));
  if (closure.isMailed) yield* mailCustomer(customer.id, { _tag: "AccountCloses", customerId: customer.id });
  return yield* auditAccount({ _tag: "ClosurePlanned", ...Struct.pick(closure, ["closesOn", "erasesOn"]) });
});

/** Lets an account go on that was to close. What ends in it by itself still does, unless that is taken back as well. */
export const withdraw = Effect.gen(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  if (customer.status === "closed") return yield* refuse("account_closed");
  yield* asked(Effect.succeed(customer.closing ?? undefined));
  yield* writer.update(customers).set({ closing: null }).where(eq(customers.id, customer.id));
  return yield* auditAccount({ _tag: "ClosureWithdrawn" });
}).pipe(Effect.withSpan("Closure.withdraw"));

/** The accounts whose day has come and in which nothing runs any more, or one if it is among them. */
export const due = Effect.fn("Closure.due")(function* (id?: CustomerId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  return yield* read.query.customers.findMany({
    columns: { id: true },
    where: {
      ...(id === undefined ? {} : { id }),
      status: { in: ["active", "inactive"] },
      RAW: ({ closing }) => sql`${closing} ->> 'closesOn' <= ${today}`,
      NOT: {
        OR: [
          { services: { status: { in: [...LiveServiceStatus.literals] } } },
          { domains: { status: { in: [...ComingDomainStatus.literals] } } },
          {
            domains: {
              status: { in: [...LiveDomainStatus.literals] },
              OR: [{ expiresOn: { isNull: true } }, { expiresOn: { gt: today } }],
            },
          },
        ],
      },
    },
  });
});

/** Closes an account whose day has come, unless something runs in it again since it was found. */
export const carryOut = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { closing } = customer;
  const found = closing === null ? [] : yield* due(customer.id);
  if (closing !== null && Array.isReadonlyArrayNonEmpty(found)) yield* Erasure.close(closing);
  return found;
}).pipe(Effect.withSpan("Closure.carryOut"));

/** Says when the data of a customer whose account has closed is erased, or leaves that to staff. */
export const eraseOn = Effect.fn("Closure.eraseOn")(function* ({ day }: ErasureDay) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  if (customer.status !== "closed" || customer.closing === null) return yield* refuse("account_open");
  if (day !== null && day <= today) return yield* refuse("erasing_too_early");
  yield* writer
    .update(customers)
    .set({ closing: { ...customer.closing, erasesOn: day } })
    .where(eq(customers.id, customer.id));
  return yield* auditAccount({ _tag: "ErasurePlanned", day });
});

/** What goes with the customer, and what stays. */
export const erasure = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const customerId = customer.id;
  const { activities, contacts, customerFiles, customerNotes, emailLogs, invoices, orders, payMethods, transactions } =
    tables;
  const papers = yield* Effect.all([
    read.$count(customerNotes, eq(customerNotes.customerId, customerId)),
    read.$count(customerFiles, eq(customerFiles.customerId, customerId)),
    read.$count(orders, eq(orders.customerId, customerId)),
  ]);
  const keptDays = yield* Backups.keptDays;
  return {
    gone: {
      contacts: yield* read.$count(contacts, eq(contacts.customerId, customerId)),
      tickets: yield* read.$count(tables.tickets, eq(tables.tickets.customerId, customerId)),
      mails: yield* read.$count(emailLogs, eq(emailLogs.customerId, customerId)),
      papers: Number.sumAll(papers),
      payMethods: yield* read.$count(payMethods, eq(payMethods.customerId, customerId)),
      activities: yield* read.$count(activities, eq(activities.customerId, customerId)),
    },
    kept: {
      // A draft was never in the books.
      invoices: yield* read.$count(invoices, and(eq(invoices.customerId, customerId), ne(invoices.status, "draft"))),
      payments: yield* read.$count(transactions, eq(transactions.customerId, customerId)),
    },
    copiesUntil: keptDays === null ? null : CalendarDate.addDays(today, keptDays),
    people: Array.map(yield* Erasure.leaving, Struct.get("email")),
  } satisfies ErasureView;
}).pipe(Effect.withSpan("Closure.erasure"));

/** Erases a customer whose account has closed, if it is the one that is meant. */
export const erase = Effect.fn("Closure.erase")(function* ({ name, withUsers }: AccountErasure) {
  const { customer } = yield* Account;
  if (customer.status !== "closed") return yield* refuse("account_open");
  if (name !== customer.name) return yield* refuse("name_differs");
  return yield* Erasure.erase(withUsers);
});
