/** What happens when an invoice is paid: everything on it is delivered. */
import { Array, Effect, HashSet, Layer, pipe, Predicate, Result, Struct } from "effect";

import * as Amount from "#domain/Amount";

import * as Affiliates from "./Affiliates.ts";
import * as DomainExtras from "./DomainExtras.ts";
import * as Domains from "./Domains.ts";
import type { Item } from "./Invoices.ts";
import { mailCustomer } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { auditAccount } from "./Operation.ts";
import * as Orders from "./Orders.ts";
import * as Services from "./Services.ts";
import * as Upgrades from "./Upgrades.ts";

/** The records of one kind that lines name, each once. */
const named = <K extends "domainExtraId" | "domainId" | "serviceAddonId" | "serviceId">(
  items: ReadonlyArray<Item>,
  key: K,
) => HashSet.fromIterable(Array.filterMap(items, (item) => Result.fromNullishOr(item[key], () => undefined)));

const deliver = Effect.fn("Fulfilment.deliver")(function* (invoice: Ledger.Invoice) {
  const { items } = invoice;
  yield* Effect.forEach(
    named(items, "serviceId"),
    Effect.fnUntraced(function* (id) {
      yield* Services.paid(id);
      const price = pipe(
        Array.filter(items, ({ serviceId }) => serviceId === id),
        Array.map(Struct.get("amount")),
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
  if (Predicate.isNotNull(invoice.orderId)) yield* Orders.paid(invoice.orderId);
  yield* auditAccount({ _tag: "InvoicePaid", ...Ledger.reference(invoice) });
  if (invoice.total > 0) yield* mailCustomer(invoice.customerId, { _tag: "InvoicePaid", invoiceId: invoice.id });
});

export const layer = Layer.succeed(Ledger.Delivery, { deliver });
