/** Raises the invoices for what a customer keeps: services, their add-ons and domains. */
import { Array, Effect, Option, Predicate, Record, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { agree, due } from "#domain/Discount";
import type { DomainId, ServiceId } from "#domain/Ids";
import type { Renewed as Kind } from "#domain/Settings";
import { LiveDomainStatus, LiveServiceStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { Account, accountWording, known, Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import * as Services from "./Services.ts";
import { termsOf } from "./Terms.ts";
import * as Upgrades from "./Upgrades.ts";

/** The periods that begin up to a day. There is more than one if the daily work has not run for long. */
const periodsUntil = (
  last: CalendarDate.CalendarDate,
  start: CalendarDate.CalendarDate,
  next: (start: CalendarDate.CalendarDate) => Option.Option<CalendarDate.CalendarDate>,
): ReadonlyArray<Cycle.Period> =>
  Array.unfold(start, (from: CalendarDate.CalendarDate) =>
    from > last
      ? Option.none()
      : Option.map(next(from), (end) => [{ start: from, end } satisfies Cycle.Period, end] as const),
  );

/**
 * The last day on which a period may begin for which the customer gets an
 * invoice today. It differs between what is paid monthly or yearly.
 */
export const horizon = Effect.map(
  Office,
  ({ settings: { invoiceDaysBefore, invoiceDaysFor }, today }) =>
    (kind: Kind) =>
      CalendarDate.addDays(today, invoiceDaysFor[kind] ?? invoiceDaysBefore),
);

/** What is paid for regularly and has a period to invoice today. */
const soon = Effect.map(horizon, (last) => ({
  OR: Array.map(Cycle.Recurring.literals, (cycle) => ({ cycle, nextInvoice: { lte: last(cycle) } })),
}));

/** The periods of something to invoice now. If that is the rule, there is one at a time, and none while one is unpaid. */
const periodsOf = Effect.fnUntraced(function* (
  what: Invoices.Renewable,
  { anchorDay, cycle, nextInvoice }: Pick<Services.Service, "anchorDay" | "cycle" | "nextInvoice">,
) {
  const { settings } = yield* Office;
  const last = yield* horizon;
  if (Predicate.isNull(nextInvoice) || !Cycle.isRecurring(cycle)) return [];
  if (settings.onlyOneUnpaid && (yield* Invoices.isOwed(what))) return [];
  const periods = periodsUntil(last(cycle), nextInvoice, (start) => Cycle.next(cycle, start, anchorDay));
  return settings.onlyOneUnpaid ? Array.take(periods, 1) : periods;
});

/**
 * What a renewal of a service costs: what was agreed, until its promotion
 * ends. The regular price is agreed from then on.
 */
const agreedPrice = Effect.fnUntraced(function* (
  service: Services.Service,
  product: Pricing.Product,
  buyer: Pricing.Buyer,
  renewal: number,
) {
  if (Predicate.isNull(service.promotionId)) return service.recurringAmount;
  const listed = yield* Pricing.list(product, buyer, service.cycle, service.choices, service.choices).pipe(
    Effect.asSome,
    // The product is not sold like this any more.
    Effect.catchTag("Refused", () => Effect.succeedNone),
  );
  if (Option.isNone(listed)) return service.recurringAmount;
  const { price, lowered } = yield* Pricing.renewalOf(service.promotionId, product, listed.value, renewal);
  if (lowered) return service.recurringAmount;
  const recurringAmount = agree(price);
  yield* Services.update(service.id, { promotionId: null, recurringAmount });
  return recurringAmount;
});

const serviceLines = Effect.fnUntraced(function* (service: Services.Service, buyer: Pricing.Buyer) {
  const wording = yield* accountWording;
  const periods = yield* periodsOf({ serviceId: service.id }, service);
  if (!Array.isReadonlyArrayNonEmpty(periods)) return [];
  const product = yield* known(Pricing.findProduct(service.productId, buyer.currency));
  // What waits for payment was priced for the period that ends now.
  yield* Upgrades.withdraw(service.id);
  const first = yield* Upgrades.nextRenewal(service.id);
  const name = Pricing.named(wording, wording.translate(product.name), service.domain);
  const open = yield* Invoices.uninvoiced({ serviceId: service.id }, service.nextDue, periods);
  const lines = yield* Effect.forEach(open, (period, index) =>
    Effect.map(agreedPrice(service, product, buyer, first + index), (agreed): Invoices.Line => ({
      kind: "service",
      serviceId: service.id,
      description: Pricing.during(wording, name, period),
      amount: due(agreed, buyer.discount),
      taxable: product.taxable,
      period,
    })),
  );
  yield* Services.update(service.id, { nextInvoice: Array.lastNonEmpty(periods).end });
  return lines;
});

/** Lines for what is to be renewed, with the service or domain that they are about. */
interface Renewed {
  readonly about: DomainId | ServiceId;
  readonly lines: ReadonlyArray<Invoices.Line>;
}

const raise = Effect.fnUntraced(function* (lines: ReadonlyArray<Invoices.Line>) {
  const { today } = yield* Office;
  const starts = Array.map(lines, ({ period }) => period?.start ?? today);
  if (!Array.isReadonlyArrayNonEmpty(starts)) return;
  yield* Invoices.raise({
    lines,
    due: Array.reduce(starts, starts[0], CalendarDate.min),
    owed: true,
    announce: true,
  });
});

/**
 * Invoices everything of the customer that is to be renewed soon: together, or
 * each service with its add-ons and each domain by itself.
 */
export const invoice = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const wording = yield* accountWording;
  if (customer.status === "closed") return;
  const buyer = yield* Pricing.buyerOf(customer);
  const last = yield* horizon;
  const begins = yield* soon;
  // Nothing more is billed once the end of a service was asked for.
  const goesOn = { status: { in: [...LiveServiceStatus.literals] }, NOT: { cancelRequests: { done: false } } };

  const services = yield* read.query.services.findMany({
    where: { customerId: customer.id, ...begins, ...goesOn },
    orderBy: { id: "asc" },
  });
  const renewed = yield* Effect.forEach(services, (service) =>
    Effect.map(serviceLines(service, buyer), (lines): Renewed => ({ about: service.id, lines })),
  );

  const addons = yield* read.query.serviceAddons.findMany({
    where: {
      ...begins,
      status: { in: [...LiveServiceStatus.literals] },
      service: { customerId: customer.id, ...goesOn },
    },
    with: { service: { columns: { domain: true } } },
    orderBy: { id: "asc" },
  });
  const added = yield* Effect.forEach(
    addons,
    Effect.fnUntraced(function* ({ service, ...addon }) {
      const { id, name, nextDue, recurringAmount, serviceId, taxable } = addon;
      const periods = yield* periodsOf({ serviceAddonId: id }, addon);
      if (!Array.isReadonlyArrayNonEmpty(periods)) return { about: serviceId, lines: [] };
      yield* Services.updateAddon(id, { nextInvoice: Array.lastNonEmpty(periods).end });
      const open = yield* Invoices.uninvoiced({ serviceAddonId: id }, nextDue, periods);
      const lines = Array.map(open, (period): Invoices.Line => ({
        kind: "addon",
        serviceAddonId: id,
        description: Pricing.during(wording, Pricing.named(wording, wording.translate(name), service.domain), period),
        amount: due(recurringAmount, buyer.discount),
        taxable,
        period,
      }));
      return { about: serviceId, lines };
    }),
  );

  const domains = yield* read.query.domains.findMany({
    where: {
      customerId: customer.id,
      autoRenew: true,
      nextInvoice: { lte: last("domains") },
      status: { in: [...LiveDomainStatus.literals] },
    },
    orderBy: { id: "asc" },
  });
  const kept = yield* Effect.forEach(
    domains,
    Effect.fnUntraced(function* ({ id, name, years, nextDue, nextInvoice: start, recurringAmount }) {
      if (settings.onlyOneUnpaid && (yield* Invoices.isOwed({ domainId: id }))) return { about: id, lines: [] };
      const end = CalendarDate.addYears(start, years);
      yield* Domains.update(id, { nextInvoice: end });
      const open = yield* Invoices.uninvoiced({ domainId: id }, nextDue, [{ start, end }]);
      const lines = Array.map(open, (period): Invoices.Line => ({
        kind: "domain_renew",
        domainId: id,
        description: wording.messages.invoice.renewal(wording.format.host(name), wording.format.count(years)),
        amount: due(recurringAmount, buyer.discount),
        taxable: settings.taxDomains,
        period,
      }));
      return { about: id, lines };
    }),
  );

  const all: ReadonlyArray<Renewed> = [...renewed, ...added, ...kept];
  const { separateInvoices } = yield* termsOf(customer);
  const invoices = separateInvoices ? Record.values(Array.groupBy(all, Struct.get("about"))) : [all];
  yield* Effect.forEach(invoices, (parts) => raise(Array.flatMap(parts, Struct.get("lines"))), { discard: true });
}).pipe(Effect.withSpan("Renewals.invoice"));
