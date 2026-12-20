/** Raises the invoices for what a customer keeps: services, their add-ons and domains. */
import { Array, Effect, Option, Order, Predicate, Record, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { agree, due } from "#domain/Discount";
import type { DomainId, ServiceId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import * as Proration from "#domain/Proration";
import { BilledServiceStatus, LiveDomainStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { Account, accountWording, known, Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import { itemName } from "./Reference.ts";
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

const endOf = (periods: ReadonlyArray<Cycle.Period>, start: CalendarDate.CalendarDate) =>
  Option.match(Array.last(periods), { onNone: () => start, onSome: Struct.get("end") });

/**
 * What a renewal of a service costs: what was agreed, until its promotion
 * ends. The regular price is agreed from then on.
 */
const agreedPrice = Effect.fnUntraced(function* (
  service: Services.Service,
  product: Pricing.Product | undefined,
  buyer: Pricing.Buyer,
  renewal: number,
) {
  if (product === undefined || Predicate.isNull(service.promotionId)) return service.recurringAmount;
  const listed = yield* Pricing.list(product, buyer, { ...service, has: service.choices }).pipe(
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

/** The last day on which a period can begin that is billed. */
const lastStart = (limits: ReadonlyArray<CalendarDate.CalendarDate | null>, last: CalendarDate.CalendarDate) =>
  Array.reduce(Array.filter(limits, Predicate.isNotNull), last, (soonest, day) =>
    CalendarDate.min(soonest, CalendarDate.addDays(day, -1)),
  );

const serviceLines = Effect.fnUntraced(function* (
  service: Services.Service,
  buyer: Pricing.Buyer,
  last: CalendarDate.CalendarDate,
) {
  const wording = yield* accountWording;
  const { completesOn, nextInvoice } = service;
  if (Predicate.isNull(nextInvoice)) return [];
  const { custom, productId } = service;
  const endsOn = yield* Services.lastDayOf(service);
  const product = Predicate.isNull(productId)
    ? undefined
    : yield* known(Pricing.findProduct(productId, buyer.currency));
  // What waits for payment was priced for the period that ends now.
  yield* Upgrades.withdraw(service.id);
  const first = yield* Upgrades.nextRenewal(service.id);
  const periods = periodsUntil(lastStart([completesOn, endsOn], last), nextInvoice, (start) =>
    Cycle.next(service.cycle, start, service.anchorDay),
  );
  const name = Pricing.named(wording, wording.translate(itemName({ custom, product: product ?? null })), service);
  const open = yield* Invoices.uninvoiced({ serviceId: service.id }, service.nextDue, periods);
  const lines = yield* Effect.forEach(open, (period, index) =>
    Effect.map(agreedPrice(service, product, buyer, first + index), (agreed): Invoices.Line => {
      const price = due(agreed, buyer.discount);
      // Nobody pays for days on which there is no service any more.
      const isCut = Predicate.isNotNull(endsOn) && endsOn < period.end;
      const paidFor = isCut ? { start: period.start, end: endsOn } : period;
      return {
        kind: "service",
        serviceId: service.id,
        description: Pricing.during(wording, name, paidFor),
        amount: isCut ? Proration.until(price, period, endsOn) : price,
        taxable: product?.taxable ?? custom?.taxable ?? true,
        period: paidFor,
      };
    }),
  );
  const end = endOf(periods, nextInvoice);
  yield* Services.update(service.id, {
    nextInvoice: Predicate.isNull(endsOn) ? end : CalendarDate.min(end, CalendarDate.max(endsOn, nextInvoice)),
  });
  return lines;
});

/** Lines for what is to be renewed, with the service or domain that they are about. */
interface Renewed {
  readonly about: DomainId | ServiceId;
  readonly gateway: GatewayName | null;
  readonly lines: ReadonlyArray<Invoices.Line>;
}

/** The service that an invoice is about: for an add-on the one that it is for. */
const mainOf = ({ id, parentId }: Services.Service) => parentId ?? id;

const raise = Effect.fnUntraced(function* (parts: ReadonlyArray<Renewed>) {
  const { today } = yield* Office;
  const lines = Array.flatMap(parts, Struct.get("lines"));
  const [gateway, ...others] = Array.dedupe(
    Array.map(
      Array.filter(parts, (part) => part.lines.length > 0),
      Struct.get("gateway"),
    ),
  );
  const starts = Array.map(lines, ({ period }) => period?.start ?? today);
  if (!Array.isReadonlyArrayNonEmpty(starts)) return;
  yield* Invoices.raise({
    lines,
    due: Array.reduce(starts, starts[0], CalendarDate.min),
    owed: true,
    // Where customers pay in different ways, they choose one.
    gateway: others.length === 0 ? (gateway ?? undefined) : undefined,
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
  const { settings, today } = yield* Office;
  const wording = yield* accountWording;
  if (customer.status === "closed") return;
  const buyer = yield* Pricing.buyerOf(customer);
  const last = CalendarDate.addDays(today, settings.invoiceDaysBefore);
  // Nothing more is billed once the end of a service was asked for.
  const isEnding = { cancelRequests: { done: false } };
  const services = yield* read.query.services.findMany({
    where: {
      customerId: customer.id,
      nextInvoice: { lte: last },
      status: { in: [...BilledServiceStatus.literals] },
      NOT: { OR: [isEnding, { parent: isEnding }] },
    },
    orderBy: { id: "asc" },
  });
  const renewed = yield* Effect.forEach(
    // Add-ons come after the service that they are for.
    Array.sort(services, Order.mapInput(Order.String, mainOf)),
    (service) =>
      Effect.map(serviceLines(service, buyer, last), (lines): Renewed => ({
        about: mainOf(service),
        gateway: service.gateway,
        lines,
      })),
  );

  const domains = yield* read.query.domains.findMany({
    where: {
      customerId: customer.id,
      autoRenew: true,
      nextInvoice: { lte: last },
      status: { in: [...LiveDomainStatus.literals] },
    },
    orderBy: { id: "asc" },
  });
  const kept = yield* Effect.forEach(
    domains,
    Effect.fnUntraced(function* ({ gateway, id, name, years, nextDue, nextInvoice: start, recurringAmount }) {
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
      return { about: id, gateway, lines };
    }),
  );

  const all: ReadonlyArray<Renewed> = [...renewed, ...kept];
  const { separateInvoices } = yield* termsOf(customer);
  const invoices = separateInvoices ? Record.values(Array.groupBy(all, Struct.get("about"))) : [all];
  yield* Effect.forEach(invoices, raise, { discard: true });
}).pipe(Effect.withSpan("Renewals.invoice"));
