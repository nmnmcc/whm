/** Orders that staff cancel or mark as fraud, with what becomes of the money, and how they come back or go for good. */
import { and, eq, inArray } from "drizzle-orm";
import { Array, Boolean, Effect, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { Refused } from "#domain/Errors";
import type { DomainId, OrderId, ServiceId } from "#domain/Ids";
import type { Reimbursement, Withdrawal } from "#domain/Orders";
import { isLiveService, isOpenService, type ServiceStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as FirstPayments from "./FirstPayments.ts";
import * as Invoices from "./Invoices.ts";
import { provision } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { asked, auditAccount, Office, operation } from "./Operation.ts";
import { find, type Found, reference, withOwnerOf } from "./Orders.ts";
import * as Payments from "./Payments.ts";
import * as Services from "./Services.ts";
import * as Stock from "./Stock.ts";

const isRunning = ({ status }: { readonly status: ServiceStatus }) => isLiveService(status);

const isWithdrawn = ({ status }: Pick<Found, "status">) => status === "cancelled" || status === "fraud";

/**
 * Withdraws an order: whatever was not set up yet, and what is unpaid for it.
 * What runs already goes on and is owed for, unless it shall be deleted.
 * Answers which services and domains go with the order.
 */
export const withdraw = Effect.fn("Withdrawals.withdraw")(function* (
  id: OrderId,
  { as: status, endsRunning }: Withdrawal,
) {
  const writer = yield* Writer;
  const { orders, services, domains } = tables;
  const order = yield* asked(find(id));
  if (isWithdrawn(order)) return yield* Ledger.refuse("order_not_pending");
  yield* writer.update(orders).set({ status, labelId: null }).where(eq(orders.id, id));
  const ended = yield* writer
    .update(services)
    .set({ status })
    .where(and(eq(services.orderId, id), eq(services.status, "pending")))
    .returning({ id: services.id, productId: services.productId, quantity: services.quantity });
  yield* Effect.forEach(ended, Services.endAddons, { discard: true });
  const unregistered = yield* writer
    .update(domains)
    .set({ status })
    .where(and(eq(domains.orderId, id), inArray(domains.status, ["pending", "pending_transfer"])))
    .returning({ id: domains.id });
  yield* Stock.giveBack(ended);
  const running = Array.map(Array.filter(order.services, isRunning), Struct.get("id"));
  if (endsRunning) {
    yield* Effect.forEach(running, (service) => provision(service, "terminateWithdrawn"), { discard: true });
  }
  const staying = new Set(endsRunning ? [] : running);
  const fallen = order.invoice?.status === "unpaid" ? (yield* Ledger.invoiceOf(order.invoice.id)).items : [];
  yield* Invoices.unbill([
    ...Array.filter(fallen, ({ serviceId }) => serviceId === null || !staying.has(serviceId)),
    // An order that came back has invoices besides its own.
    ...Array.flatten(yield* Effect.forEach(ended, ({ id: service }) => Services.unpaidLines(service))),
    ...Array.flatten(yield* Effect.forEach(unregistered, ({ id: domain }) => Domains.unpaidLines(domain))),
  ]);
  yield* auditAccount({ _tag: status === "fraud" ? "OrderMarkedFraud" : "OrderCancelled", ...reference(order) });
  return new Set<DomainId | ServiceId>([
    ...Array.map([...ended, ...unregistered], (each) => each.id),
    ...(endsRunning ? running : []),
  ]);
});

/** How much of what a paid invoice holds is for some services and domains: what is more than the rest of it is worth. */
const heldFor = (invoice: Ledger.Invoice, subjects: ReadonlySet<DomainId | ServiceId>): Amount.Amount => {
  const others = Array.filter(invoice.items, ({ domainId, serviceId }) => {
    const subject = serviceId ?? domainId;
    return subject === null || !subjects.has(subject);
  });
  const held = Ledger.heldBy(invoice);
  return Amount.subtract(held, Amount.min(held, Invoices.worthOf(invoice, others)));
};

/**
 * Withdraws an order and turns what its invoice holds for that into credit,
 * apart from what the payment provider is to pay back, which is answered.
 */
const giveBack = Effect.fnUntraced(function* (id: OrderId, { way, ...withdrawal }: Reimbursement) {
  const order = yield* asked(find(id));
  if (order.invoice?.status !== "paid") return yield* Ledger.refuse("order_not_paid");
  const gone = yield* withdraw(id, withdrawal);
  const invoice = yield* Ledger.invoiceOf(order.invoice.id);
  const left = heldFor(invoice, gone);
  const refunds = way === "provider" ? yield* Payments.returnable(invoice, left) : [];
  const credited = Amount.subtract(left, Amount.sumAll(Array.map(refunds, Struct.get("amount"))));
  yield* Ledger.giveBack(invoice, credited, order.number);
  return refunds;
});

/** Withdraws an order and gives back what was paid for it. The order is withdrawn even if the payment provider refuses. */
export const refund = Effect.fn("Withdrawals.refund")(function* (id: OrderId, reimbursement: Reimbursement) {
  const refunds = yield* operation(withOwnerOf(id)(giveBack(id, reimbursement)));
  yield* Effect.forEach(
    refunds,
    ({ amount, payment }) => Payments.refund(payment, { amount, way: { _tag: "Gateway" } }),
    { discard: true },
  ).pipe(
    Effect.catchTag("ModuleError", ({ detail }) => Effect.fail(new Refused({ rule: "order_not_refunded", detail }))),
  );
});

/** The services that never ran and were withdrawn with their order. */
const withdrawnWith = (order: Found) =>
  isWithdrawn(order)
    ? Array.filter(order.services, ({ status, terminatedOn }) => status === order.status && terminatedOn === null)
    : [];

/** The domains that were never here and were withdrawn with their order. */
const domainsWith = (order: Found) =>
  isWithdrawn(order) ? Array.filter(order.domains, ({ status }) => status === order.status) : [];

/** An add-on does not come back for a service that has ended since. */
const hasHome = (order: Found, { parent }: Found["services"][number]): boolean =>
  Predicate.isNullish(parent) ||
  isOpenService(parent.status) ||
  Array.some(withdrawnWith(order), ({ id }) => id === parent.id);

/** Invoices what has come back with its order, unless that was sold without an invoice or is still paid for. */
const billAgain = Effect.fnUntraced(function* (
  { id, invoice }: Found,
  services: ReadonlyArray<Services.Service>,
  domains: ReadonlyArray<Domains.Domain>,
) {
  if (Predicate.isNullish(invoice)) return;
  const subjects = new Set<DomainId | ServiceId>(Array.map([...services, ...domains], (each) => each.id));
  if (invoice.status === "paid" && heldFor(yield* Ledger.invoiceOf(invoice.id), subjects) > 0) return;
  const lines = [
    ...(yield* Effect.forEach(services, FirstPayments.forService)),
    ...(yield* Effect.forEach(domains, (domain) =>
      FirstPayments.forDomain(domain, domain.kind === "register" ? "domain_register" : "domain_transfer"),
    )),
  ];
  if (Array.isReadonlyArrayEmpty(lines)) return;
  const writer = yield* Writer;
  const { settings, today } = yield* Office;
  const { invoices } = tables;
  // An order has one invoice, which is the new one if the old one is for nothing any more.
  const isFirst = invoice.status === "cancelled" || invoice.status === "refunded";
  if (isFirst) yield* writer.update(invoices).set({ orderId: null }).where(eq(invoices.orderId, id));
  yield* Invoices.raise({
    lines,
    due: CalendarDate.addDays(today, settings.firstInvoiceDays),
    orderId: isFirst ? id : undefined,
    announce: settings.mailFirstInvoice,
  });
});

/** Has an order wait for staff again. What was withdrawn with it waits as well, and is invoiced again unless it is paid. */
export const reopen = Effect.fn("Withdrawals.reopen")(function* (id: OrderId) {
  const writer = yield* Writer;
  const { domains, orders, services } = tables;
  const order = yield* asked(find(id));
  if (order.status === "pending") return yield* Ledger.refuse("order_is_pending");
  yield* writer.update(orders).set({ status: "pending", labelId: null }).where(eq(orders.id, id));
  const returning = Array.filter(withdrawnWith(order), (service) => hasHome(order, service));
  const waiting = yield* writer
    .update(services)
    .set({ status: "pending" })
    .where(inArray(services.id, Array.map(returning, Struct.get("id"))))
    .returning();
  yield* Stock.take(waiting);
  const wanted = yield* writer
    .update(domains)
    .set({ status: "pending" })
    .where(inArray(domains.id, Array.map(domainsWith(order), Struct.get("id"))))
    .returning();
  yield* billAgain(order, waiting, wanted);
  return yield* auditAccount({ _tag: "OrderReopened", ...reference(order) });
});

const isUnbilled = (what: Invoices.Named) => Effect.map(Invoices.isBilled(what), Boolean.not);

/** Deletes an order that was withdrawn, and the records of what never ran unless an invoice that counts names them. */
export const remove = Effect.fn("Withdrawals.remove")(function* (id: OrderId) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { domains, orders, services } = tables;
  const order = yield* asked(find(id));
  yield* writer.delete(orders).where(eq(orders.id, id));
  const idle = Array.map(
    yield* Effect.filter(withdrawnWith(order), (service) => isUnbilled({ serviceId: service.id })),
    Struct.get("id"),
  );
  // A service stays as long as one of its add-ons does.
  const addons = yield* read.query.services.findMany({
    where: { parentId: { in: idle }, id: { notIn: idle } },
    columns: { parentId: true },
  });
  const needed = new Set(Array.map(addons, Struct.get("parentId")));
  yield* writer.delete(services).where(
    inArray(
      services.id,
      Array.filter(idle, (each) => !needed.has(each)),
    ),
  );
  const unregistered = yield* Effect.filter(domainsWith(order), (domain) => isUnbilled({ domainId: domain.id }));
  yield* writer.delete(domains).where(inArray(domains.id, Array.map(unregistered, Struct.get("id"))));
  yield* auditAccount({ _tag: "RecordDeleted", record: "order", name: order.number });
});
