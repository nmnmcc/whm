/** Raises the invoices for what a customer keeps: services, their add-ons and domains. */
import { Array, Effect, Option, Order, Predicate, Record, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { Cart } from "#domain/Cart";
import * as Cycle from "#domain/Cycle";
import { type Agreed, agree, due } from "#domain/Discount";
import type { DomainId, ServiceId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import * as Proration from "#domain/Proration";
import type { RenewalFilter, RenewalOffer } from "#domain/Renewals";
import { BilledServiceStatus, isBilledService, LiveDomainStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import { given } from "./database/Search.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { refuse } from "./Ledger.ts";
import { Account, accountWording, known, ofAccount, Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import { itemName, itemTaxable, ofService, serviceName } from "./Reference.ts";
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
  const agreed = { price: service.recurringAmount, isNew: false };
  if (product === undefined || Predicate.isNull(service.promotionId)) return agreed;
  const listed = yield* Pricing.list(product, buyer, { ...service, has: service.choices }).pipe(
    Effect.asSome,
    // The product is not sold like this any more.
    Effect.catchTag("Refused", () => Effect.succeedNone),
  );
  if (Option.isNone(listed)) return agreed;
  const { price, lowered } = yield* Pricing.renewalOf(service.promotionId, product, listed.value, renewal);
  return lowered ? agreed : { price: agree(price), isNew: true };
});

const productOf = ({ productId }: Services.Service, { currency }: Pricing.Buyer) =>
  Predicate.isNull(productId) ? Effect.undefined : known(Pricing.findProduct(productId, currency));

/** A line that bills a service for a period, with the price that is agreed from then on. */
interface Renewal {
  readonly service: Services.Service;
  readonly price: Agreed;
  readonly isNew: boolean;
  readonly line: Invoices.Line & { readonly period: Cycle.Period };
}

/** Prices periods of a service that follow each other. */
const priced = Effect.fnUntraced(function* (
  service: Services.Service,
  buyer: Pricing.Buyer,
  periods: ReadonlyArray<Cycle.Period>,
) {
  const { wording } = buyer;
  const { custom } = service;
  const product = yield* productOf(service, buyer);
  const endsOn = yield* Services.lastDayOf(service);
  const first = yield* Upgrades.nextRenewal(service.id);
  const item = { custom, product: product ?? null };
  const name = Pricing.named(wording, wording.translate(itemName(item)), service);
  const { taxable } = itemTaxable(item);
  return yield* Effect.forEach(periods, (period, index) =>
    Effect.map(agreedPrice(service, product, buyer, first + index), ({ isNew, price }): Renewal => {
      const full = due(price, buyer.terms, { taxable });
      // Nobody pays for days on which there is no service any more.
      const isCut = Predicate.isNotNull(endsOn) && endsOn < period.end;
      const paidFor = isCut ? { start: period.start, end: endsOn } : period;
      return {
        service,
        price,
        isNew,
        line: {
          kind: "service",
          serviceId: service.id,
          description: Pricing.during(wording, name, paidFor),
          amount: isCut ? Proration.until(full, period, endsOn) : full,
          taxable,
          period: paidFor,
        },
      };
    }),
  );
});

/** Keeps the prices that are agreed because a promotion has ended. */
const keepPrices = (renewals: ReadonlyArray<Renewal>) =>
  Effect.forEach(
    Array.filter(renewals, ({ isNew }) => isNew),
    ({ price, service }) => Services.update(service.id, { promotionId: null, recurringAmount: price }),
    { discard: true },
  );

/** The last day on which a period can begin that is billed. */
const lastStart = (limits: ReadonlyArray<CalendarDate.CalendarDate | null>, last: CalendarDate.CalendarDate) =>
  Array.reduce(Array.filter(limits, Predicate.isNotNull), last, (soonest, day) =>
    CalendarDate.min(soonest, CalendarDate.addDays(day, -1)),
  );

/** The periods of a service that begin up to a day and are not billed yet. */
const openPeriods = Effect.fnUntraced(function* (service: Services.Service, last: CalendarDate.CalendarDate) {
  const { anchorDay, completesOn, cycle, nextInvoice } = service;
  if (Predicate.isNull(nextInvoice)) return [];
  const endsOn = yield* Services.lastDayOf(service);
  return periodsUntil(lastStart([completesOn, endsOn], last), nextInvoice, (start) =>
    Cycle.next(cycle, start, anchorDay),
  );
});

/**
 * Takes off the invoice of an order what its customer wanted to pay ahead and
 * has not. It is billed now like any renewal, and owed.
 */
const withdrawAhead = Effect.fnUntraced(function* ({ id, nextInvoice }: Services.Service) {
  if (Predicate.isNull(nextInvoice)) return;
  const { read } = yield* Database;
  const lines = yield* read.query.invoiceItems.findMany({
    where: {
      serviceId: id,
      kind: "service",
      periodStart: { gte: nextInvoice },
      invoice: { status: "unpaid", owed: false },
    },
  });
  yield* Invoices.unbill(lines);
});

const serviceLines = Effect.fnUntraced(function* (
  service: Services.Service,
  buyer: Pricing.Buyer,
  last: CalendarDate.CalendarDate,
) {
  const { nextInvoice } = service;
  if (Predicate.isNull(nextInvoice)) return [];
  // What waits for payment was priced for the period that ends now.
  yield* Upgrades.withdraw(service.id);
  yield* withdrawAhead(service);
  const periods = yield* openPeriods(service, last);
  const open = yield* Invoices.uninvoiced({ serviceId: service.id }, service.nextDue, periods);
  const renewals = yield* priced(service, buyer, open);
  yield* keepPrices(renewals);
  const endsOn = yield* Services.lastDayOf(service);
  const end = endOf(periods, nextInvoice);
  yield* Services.update(service.id, {
    nextInvoice: Predicate.isNull(endsOn) ? end : CalendarDate.min(end, CalendarDate.max(endsOn, nextInvoice)),
  });
  return Array.map(renewals, Struct.get("line"));
});

/**
 * The next period of a service that its customer wants to pay for before it
 * is invoiced, with its price. The date up to which it is paid for moves when
 * the money is there.
 */
const ahead = Effect.fnUntraced(function* (service: Services.Service, buyer: Pricing.Buyer) {
  const { settings, today } = yield* Office;
  const { cycle, nextInvoice, status } = service;
  yield* Services.requireChangeable(service);
  const isOffered = settings.renewAhead && isBilledService(status) && Cycle.isRecurring(cycle);
  if (!isOffered || Predicate.isNull(nextInvoice)) return yield* refuse("renewal_not_offered");
  const product = yield* productOf(service, buyer);
  const days = (product?.renewAhead ?? settings.renewAheadDays)[cycle];
  const [period] = yield* openPeriods(service, CalendarDate.max(nextInvoice, today));
  if (days === 0 || nextInvoice > CalendarDate.addDays(today, days) || period === undefined) {
    return yield* refuse("renewal_not_offered");
  }
  return yield* priced(service, buyer, [period]);
});

/** The services that the customer can renew now. */
export const offers = Effect.fn("Renewals.offers")(function* ({ service: id }: RenewalFilter) {
  const { read } = yield* Database;
  const { customer, currency } = yield* Account;
  const { settings } = yield* Office;
  if (!settings.renewAhead) return [];
  const buyer = yield* Pricing.buyerOf(customer);
  const services = yield* read.query.services.findMany({
    where: { id: given(id), customerId: customer.id, status: "active" },
    with: ofService.with,
    orderBy: { id: "asc" },
  });
  const found = yield* Effect.forEach(services, (service) =>
    ahead(service, buyer).pipe(
      Effect.map(
        Array.map(({ line: { amount, period } }): RenewalOffer => ({
          service: serviceName(service),
          price: { amount, currency },
          period,
        })),
      ),
      Effect.catchTag("Refused", () => Effect.succeed([])),
    ),
  );
  return Array.flatten(found);
});

/** Prices everything in a cart: what is new, and what is renewed. */
export const cart = Effect.fn("Renewals.cart")(function* (
  wanted: Pick<Cart, "renewals"> & Pricing.WantedCart,
  buyer: Pricing.Buyer,
) {
  const { id: customerId } = buyer;
  const renewals = yield* Effect.forEach(wanted.renewals, (id, index) =>
    (Predicate.isNull(customerId)
      ? refuse("renewal_not_offered")
      : ofAccount(customerId)(Effect.flatMap(Services.serviceOf(id), (service) => ahead(service, buyer)))
    ).pipe(
      // A cart can be older than whoever is signed in now, and says which part of it is not theirs.
      Effect.catchTag("NotFound", () => refuse("renewal_not_offered")),
      Pricing.about(`renewals.${index}`),
    ),
  );
  const all = Array.flatten(renewals);
  return { ...(yield* Pricing.cart(wanted, buyer, Array.map(all, Struct.get("line")))), renewals: all };
});
export type PricedCart = Effect.Success<ReturnType<typeof cart>>;

/** Prepares services for an order that renews them. A change that waits for payment was priced for another period. */
export const prepare = Effect.fn("Renewals.prepare")(function* (renewals: ReadonlyArray<Renewal>) {
  yield* Effect.forEach(renewals, ({ service }) => Upgrades.withdraw(service.id), { discard: true });
  yield* keepPrices(renewals);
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

  const taxed = { taxable: settings.taxDomains };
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
        amount: due(recurringAmount, buyer.terms, taxed),
        ...taxed,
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
