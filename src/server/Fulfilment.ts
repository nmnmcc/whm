/** What happens when an invoice is paid, and when that turns out not to be so. */
import { Array, Effect, HashSet, Layer, pipe, Predicate, Result } from "effect";

import * as Amount from "#domain/Amount";
import { restOf } from "#domain/Corrections";

import * as Affiliates from "./Affiliates.ts";
import * as Corrections from "./Corrections.ts";
import { Database } from "./database/Database.ts";
import * as DomainExtras from "./DomainExtras.ts";
import * as Domains from "./Domains.ts";
import type { Item } from "./Invoices.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { auditAccount, known } from "./Operation.ts";
import * as Orders from "./Orders.ts";
import * as Services from "./Services.ts";
import * as Upgrades from "./Upgrades.ts";

/** The records of one kind that lines name, each once. */
const named = <K extends "domainExtraId" | "domainId" | "serviceAddonId" | "serviceId">(
  items: ReadonlyArray<Item>,
  key: K,
) => HashSet.fromIterable(Array.filterMap(items, (item) => Result.fromNullishOr(item[key], () => undefined)));

const deliver = Effect.fn("Fulfilment.deliver")(function* (invoice: Ledger.Invoice) {
  const { read } = yield* Database;
  const items = Corrections.billedOf(invoice);
  yield* Effect.forEach(
    named(items, "serviceId"),
    Effect.fnUntraced(function* (id) {
      yield* Services.paid(id);
      const price = pipe(
        Array.filter(items, ({ serviceId }) => serviceId === id),
        Array.map(restOf),
        Amount.sumAll,
      );
      yield* Affiliates.earn(invoice.id, id, price);
    }),
    { discard: true },
  );
  yield* Effect.forEach(named(items, "serviceAddonId"), Services.addonPaid, { discard: true });
  yield* Effect.forEach(named(items, "domainId"), Domains.paid, { discard: true });
  // How long an extra is paid for depends on its domain.
  yield* Effect.forEach(named(items, "domainExtraId"), DomainExtras.paid, { discard: true });
  yield* Effect.forEach(
    items,
    ({ upgradeId, periodStart, periodEnd }) =>
      Predicate.isNull(upgradeId)
        ? Effect.void
        : Upgrades.apply(
            upgradeId,
            Predicate.isNull(periodStart) || Predicate.isNull(periodEnd)
              ? undefined
              : { start: periodStart, end: periodEnd },
          ),
    { discard: true },
  );
  const orders = yield* read.query.orders.findMany({ where: { invoiceId: invoice.id }, columns: { id: true } });
  yield* Effect.forEach(orders, ({ id }) => Orders.paid(id), { discard: true });
  yield* auditAccount({ _tag: "InvoicePaid", ...Ledger.reference(invoice) });
  if (invoice.payable > 0) yield* mailCustomer(invoice.customerId, { _tag: "InvoicePaid", invoiceId: invoice.id });
});

const retract = Effect.fn("Fulfilment.retract")(function* (invoice: Ledger.Invoice) {
  const { read } = yield* Database;
  const items = Array.filter(Corrections.billedOf(invoice), ({ kind }) => kind !== "promo" && kind !== "setup");
  const linesOf = <K extends "domainId" | "serviceAddonId" | "serviceId">(key: K, id: Item[K]) =>
    Array.filter(items, (item) => item[key] === id);
  yield* Effect.forEach(
    named(items, "serviceId"),
    (id) => Effect.flatMap(Services.serviceFrom(id), (service) => Services.retract(service, linesOf("serviceId", id))),
    { discard: true },
  );
  yield* Effect.forEach(
    named(items, "serviceAddonId"),
    (id) =>
      Effect.flatMap(known(read.query.serviceAddons.findFirst({ where: { id } })), (addon) =>
        Services.retractAddon(addon, linesOf("serviceAddonId", id)),
      ),
    { discard: true },
  );
  yield* Effect.forEach(
    named(items, "domainId"),
    (id) => Effect.flatMap(Domains.domainFrom(id), (domain) => Domains.retract(domain, linesOf("domainId", id))),
    { discard: true },
  );
});

export const layer = Layer.succeed(Ledger.Delivery, { deliver, retract });
