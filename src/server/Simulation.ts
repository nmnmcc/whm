/**
 * What the rules that wait in the draft would do to the invoices that are unpaid, beside what is done by those that
 * hold. It is only counted out: nobody gets a mail, and nothing is charged or suspended.
 */
import { Array, Effect, HashMap, Option, Order, Stream, Struct } from "effect";

import type { InvoiceId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { InvoiceSimulation, MovedSuspension, MovedSuspensionFilter } from "#domain/Simulation";

import * as Ahead from "./Ahead.ts";
import { Database } from "./database/Database.ts";
import { after } from "./database/Search.ts";
import * as Ledger from "./Ledger.ts";
import { asked, Office } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import { ofCustomer, ofInvoice, ofName, ofService, serviceName } from "./Reference.ts";
import * as Settings from "./Settings.ts";

/** So many invoices are looked at in one go. */
const several = 200;

const newestFirst = Order.flip(Order.mapInput(Order.String, ({ id }: Ahead.Found) => id));

/** The rules as they are, and as they would be once the draft is published. */
const both = Effect.gen(function* () {
  const { settings: now, today } = yield* Office;
  const { rules } = yield* Settings.drafted;
  return { now, drafted: { ...now, ...rules }, today };
});

const idsOf = (invoice: Ahead.Found) =>
  Array.dedupe(Array.map(Ahead.lateServices(invoice), ({ service }) => service.id));

/** What the services of some invoices are called, each invoice with its own. */
const servicesOf = Effect.fnUntraced(function* (invoices: ReadonlyArray<Ahead.Found>) {
  const { read } = yield* Database;
  const found = yield* read.query.services.findMany({
    ...ofService,
    where: { id: { in: Array.flatMap(invoices, idsOf) } },
  });
  const names = HashMap.fromIterable(Array.map(found, (service) => [service.id, serviceName(service)] as const));
  return (invoice: Ahead.Found) => Array.getSomes(Array.map(idsOf(invoice), (id) => HashMap.get(names, id)));
});

/** The invoices whose services the draft would have suspended on another day, the newest first. */
export const movedSuspensions = Effect.fn("Simulation.movedSuspensions")(function* ({ before }: MovedSuspensionFilter) {
  const { read } = yield* Database;
  const { drafted, now, today } = yield* both;
  if (now.suspendAfter === drafted.suspendAfter) return pageOf<MovedSuspension>([]);

  const moved = yield* Stream.paginate(before, (last: InvoiceId | undefined) =>
    Effect.gen(function* () {
      const part = yield* read.query.invoices.findMany({
        columns: { id: true },
        where: { status: "unpaid", id: after(last) },
        orderBy: { id: "desc" },
        limit: several,
      });
      const ids = Array.map(part, Struct.get("id"));
      const invoices = Array.sort(yield* Ahead.find({ id: { in: [...ids] } }), newestFirst);
      const changed = Array.filter(
        Array.map(invoices, (invoice) => ({
          invoice,
          now: Ahead.suspendedOn(invoice, now.suspendAfter, today),
          drafted: Ahead.suspendedOn(invoice, drafted.suspendAfter, today),
        })),
        (one) => one.now !== one.drafted,
      );
      return [changed, ids.length < several ? Option.none() : Array.last(ids)] as const;
    }),
  ).pipe(Stream.take(size + 1), Stream.runCollect);

  const services = yield* servicesOf(Array.map(moved, Struct.get("invoice")));
  const customers = yield* read.query.customers.findMany({
    ...ofName,
    where: { id: { in: Array.map(moved, ({ invoice }) => invoice.customerId) } },
  });
  const customerOf = HashMap.fromIterable(Array.map(customers, (customer) => [customer.id, customer] as const));
  return pageOf(
    Array.getSomes(
      Array.map(moved, ({ drafted: then, invoice, now: until }) =>
        Option.map(HashMap.get(customerOf, invoice.customerId), (customer): MovedSuspension => ({
          ...Struct.pick(invoice, ["id", "number", "status"]),
          customer,
          services: services(invoice),
          now: until,
          drafted: then,
        })),
      ),
    ),
  );
});

/** Everything that is done about an unpaid invoice, by the rules that hold and by those of the draft. */
export const simulateInvoice = Effect.fn("Simulation.simulateInvoice")(function* (id: InvoiceId) {
  const { read } = yield* Database;
  const { drafted, now, today } = yield* both;
  const [found] = yield* Ahead.find({ id: { in: [id] } });
  const named = yield* asked(
    read.query.invoices.findFirst({ ...ofInvoice, where: { id, status: "unpaid" }, with: { customer: ofCustomer } }),
  );
  const unpaid = yield* asked(Effect.succeed(found));
  const usable = yield* Payments.available;
  const isCharged = Ahead.methodFor(unpaid, usable) !== undefined && !unpaid.customer.chargeExempt;
  const { money: currency, ...customer } = named.customer;
  return {
    ...Struct.pick(named, ["id", "number", "status"]),
    customer,
    services: (yield* servicesOf([unpaid]))(unpaid),
    dueOn: unpaid.dueOn,
    balance: { amount: Ledger.balanceOf(unpaid), currency },
    now: Ahead.plan(unpaid, isCharged, now, today),
    drafted: Ahead.plan(unpaid, isCharged, drafted, today),
  } satisfies InvoiceSimulation;
});
