/**
 * What an operation would bring with it. It is done as in earnest and then
 * taken back, so nobody writes down a second time what follows from what, and
 * what the rules forbid is refused here too.
 */
import { inArray } from "drizzle-orm";
import { Array, Data, Deferred, Effect, HashMap, HashSet, Number, Option, Order, Ref, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { Consequence, type Consequences } from "#domain/Consequences";
import type { CustomerId, InvoiceId, ServiceId } from "#domain/Ids";
import type { Job } from "#domain/Job";

import { Actor } from "./Actor.ts";
import * as Ahead from "./Ahead.ts";
import { Database } from "./database/Database.ts";
import { ticketFees, tickets } from "./database/schema/index.ts";
import * as Jobs from "./Jobs.ts";
import { balanceOf } from "./Ledger.ts";
import { Herald, lockAccounts, operation } from "./Operation.ts";
import { ofCustomer, ofInvoice, ofService, serviceName } from "./Reference.ts";
import { permitted } from "./Staff.ts";

/** Ends the transaction, so that nothing of it stays. */
class Undone extends Data.TaggedError("Undone") {}

/** Nothing is said of what there is none of. */
export const counting = (_tag: Extract<Consequence, { readonly count: number }>["_tag"], count: number): Consequences =>
  count === 0 ? [] : [{ _tag, count }];

const dayIn = (days: Ahead.Days, id: ServiceId) => Option.getOrNull(HashMap.get(days, id));

/** The services that are suspended on another day than before. */
const suspensions = Effect.fnUntraced(function* (before: Ahead.Days, after: Ahead.Days) {
  const { read } = yield* Database;
  const moved = Array.filter(
    Array.dedupe([...HashMap.keys(before), ...HashMap.keys(after)]),
    (id) => dayIn(before, id) !== dayIn(after, id),
  );
  if (Array.isReadonlyArrayEmpty(moved)) return [];
  const services = yield* read.query.services.findMany({
    ...ofService,
    where: { id: { in: moved } },
    orderBy: { id: "asc" },
  });
  return Array.map(services, (service): Consequence => ({
    _tag: "Suspension",
    service: serviceName(service),
    from: dayIn(before, service.id),
    to: dayIn(after, service.id),
  }));
});

/** What some customers have to pay, as far as it is on invoices. */
const owedBy = Effect.fnUntraced(function* (customers: ReadonlyArray<CustomerId>) {
  const { read } = yield* Database;
  const found = yield* read.query.invoices.findMany({
    ...ofInvoice,
    columns: { ...ofInvoice.columns, credit: true, paid: true, payable: true },
    where: { customerId: { in: [...customers] }, status: "unpaid" },
    with: { customer: ofCustomer },
    orderBy: { id: "asc" },
  });
  return Array.map(found, ({ credit, customer: { money: currency, ...customer }, paid, payable, ...invoice }) => ({
    invoice,
    customer,
    currency,
    payable,
    balance: balanceOf({ credit, paid, payable }),
  }));
});
type Owed = Effect.Success<ReturnType<typeof owedBy>>;

/** The invoices that were withdrawn or reduced since, or have got money or lost some. */
const reliefs = Effect.fnUntraced(function* (before: Owed) {
  const { read } = yield* Database;
  const now = yield* read.query.invoices.findMany({
    where: { id: { in: Array.map(before, ({ invoice }) => invoice.id) } },
    columns: { id: true, status: true, credit: true, paid: true, payable: true },
  });
  return Array.flatMap(before, ({ balance, currency, invoice, payable }): Consequences => {
    const after = Array.findFirst(now, ({ id }) => id === invoice.id);
    if (Option.isNone(after)) return [];
    const isWhole = after.value.status === "cancelled";
    const by = isWhole ? balance : Amount.subtract(payable, after.value.payable);
    const left = isWhole || after.value.status === "paid" ? Amount.zero : balanceOf(after.value);
    return [
      ...(by > 0 ? [{ _tag: "Relief", invoice, by: { amount: by, currency }, isWhole } as const] : []),
      ...(by === 0 && left !== balance
        ? [{ _tag: "Settled", invoice, from: { amount: balance, currency }, to: { amount: left, currency } } as const]
        : []),
    ];
  });
});

/** What some customers have paid of their invoices, so that it is known afterwards which of them they owe again. */
const paidBy = Effect.fnUntraced(function* (customers: ReadonlyArray<CustomerId>) {
  const { read } = yield* Database;
  const found = yield* read.query.invoices.findMany({
    where: { customerId: { in: [...customers] }, status: "paid" },
    columns: { id: true },
  });
  return HashSet.fromIterable(Array.map(found, Struct.get("id")));
});

/** The invoices that were not there before, or were paid. */
const bills = (before: Owed, paid: HashSet.HashSet<InvoiceId>, after: Owed): Consequences =>
  Array.map(
    Array.differenceWith<Owed[number]>((one, other) => one.invoice.id === other.invoice.id)(after, before),
    ({ balance, currency, customer, invoice }) =>
      HashSet.has(paid, invoice.id)
        ? { _tag: "Owed", invoice, of: { amount: balance, currency } }
        : { _tag: "Bill", customer, of: { amount: balance, currency } },
  );

/** How much paid work is proposed in the tickets of some customers, whatever they have said of it. */
const proposedTo = Effect.fnUntraced(function* (customers: ReadonlyArray<CustomerId>) {
  const { read } = yield* Database;
  return yield* read.$count(
    ticketFees,
    inArray(
      ticketFees.ticketId,
      read
        .select({ id: tickets.id })
        .from(tickets)
        .where(inArray(tickets.customerId, [...customers])),
    ),
  );
});

const isOfInvoices = Consequence.isAnyOf(["Relief", "Settled", "Bill", "Owed", "Uncharged", "CreditNote"]);

/** Staff who may not see what customers owe learn how much happens to invoices, and nothing about any of them. */
const toldTo = Effect.fnUntraced(function* (found: Consequences) {
  const actor = yield* Actor;
  if (actor._tag !== "Admin" || (yield* permitted)("billing")) return found;
  return [
    ...Array.filter(found, (each) => !isOfInvoices(each)),
    ...counting("Invoices", Array.length(Array.filter(found, isOfInvoices))),
  ];
});

/** What would come of something that is done to the accounts of some customers, with what the work itself says of that. */
export const foretold = Effect.fn("Consequences.foretold")(function* <E, R>(
  customers: ReadonlyArray<CustomerId>,
  work: Effect.Effect<Consequences, E, R>,
) {
  const found = yield* Deferred.make<Consequences>();
  const ordered = yield* Ref.make<ReadonlyArray<Job>>([]);
  const jobs = yield* Jobs.make({
    ...(yield* Jobs.Jobs),
    offer: (job) => Ref.update(ordered, Array.append(job)),
  });
  yield* operation(
    Effect.gen(function* () {
      // What a lost race has ordered is not ordered again.
      yield* Ref.set(ordered, []);
      yield* lockAccounts(customers);
      const before = yield* Ahead.suspensionsOf(customers);
      const owed = yield* owedBy(customers);
      const paid = yield* paidBy(customers);
      const proposed = yield* proposedTo(customers);
      const said = yield* work;
      const moved = yield* suspensions(before, yield* Ahead.suspensionsOf(customers));
      const money = [...(yield* reliefs(owed)), ...bills(owed, paid, yield* owedBy(customers))];
      const withdrawn = proposed - (yield* proposedTo(customers));
      yield* Database.use(({ hold }) => hold);
      const count = Array.length(Array.filter(yield* Ref.get(ordered), ({ _tag }) => _tag === "Mail"));
      yield* Deferred.succeed(
        found,
        yield* toldTo([...said, ...money, ...counting("Proposals", withdrawn), ...counting("Mails", count), ...moved]),
      );
      return yield* new Undone();
    }),
  ).pipe(
    Effect.provideService(Jobs.Jobs, jobs),
    // Nobody hears of what does not happen.
    Effect.provideService(Herald, Herald.of({ tell: () => Effect.void })),
    Effect.catchTag("Undone", () => Effect.void),
  );
  return yield* Deferred.await(found);
});

/** What would come of something that is done to the accounts of some customers. */
export const foreseen = <A, E, R>(customers: ReadonlyArray<CustomerId>, work: Effect.Effect<A, E, R>) =>
  foretold(customers, Effect.as(work, []));

/** What is suspended first comes first. */
const byDay = Order.mapInput(
  Order.String,
  ({ from, to }: Extract<Consequence, { readonly _tag: "Suspension" }>) => from ?? to ?? "",
);

const sumOf = (some: ReadonlyArray<{ readonly count: number }>) => Number.sumAll(Array.map(some, Struct.get("count")));

/** What several operations bring with them, each of which is on an account of its own. */
export const together = (found: ReadonlyArray<Consequences>): Consequences => {
  const all = Array.flatten(found);
  const suspended = Array.filter(all, Consequence.guards.Suspension);
  const mails = Array.filter(all, Consequence.guards.Mails);
  const proposals = Array.filter(all, Consequence.guards.Proposals);
  const invoices = Array.filter(all, Consequence.guards.Invoices);
  const others = Array.filter(all, Consequence.isAnyOf(["Customer", "Renewal", "Relief", "Settled", "Bill", "Owed"]));
  return [
    ...others,
    ...counting("Invoices", sumOf(invoices)),
    ...counting("Proposals", sumOf(proposals)),
    ...counting("Mails", sumOf(mails)),
    ...Array.sort(suspended, byDay),
  ];
};
