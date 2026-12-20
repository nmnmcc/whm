/** Raises the invoices for what a customer keeps: services, their add-ons and domains. */
import { Array, Effect, Option, Predicate, Record, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { agree, charged, due } from "#domain/Discount";
import { type LateTerm, stageAfter } from "#domain/Extensions";
import type { DomainId, ServiceId } from "#domain/Ids";
import { isLiveDomain, LiveServiceStatus } from "#domain/Vocabulary";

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

const endOf = (periods: ReadonlyArray<Cycle.Period>, start: CalendarDate.CalendarDate) =>
  Option.match(Array.last(periods), { onNone: () => start, onSome: Struct.get("end") });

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

const serviceLines = Effect.fnUntraced(function* (
  service: Services.Service,
  buyer: Pricing.Buyer,
  last: CalendarDate.CalendarDate,
) {
  const wording = yield* accountWording;
  const { nextInvoice } = service;
  if (Predicate.isNull(nextInvoice)) return [];
  const product = yield* known(Pricing.findProduct(service.productId, buyer.currency));
  // What waits for payment was priced for the period that ends now.
  yield* Upgrades.withdraw(service.id);
  const first = yield* Upgrades.nextRenewal(service.id);
  const periods = periodsUntil(last, nextInvoice, (start) => Cycle.next(service.cycle, start, service.anchorDay));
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
  yield* Services.update(service.id, { nextInvoice: endOf(periods, nextInvoice) });
  return lines;
});

/** The fee for renewing a domain in a stage after its expiry. */
const lateLine = Effect.fnUntraced(function* (
  { id, name }: Domains.Domain,
  { fee, stage }: LateTerm,
  { discount, wording }: Pricing.Buyer,
) {
  const { settings } = yield* Office;
  return {
    kind: "domain_late",
    domainId: id,
    description: wording.messages.invoice.late[stage](wording.format.host(name)),
    amount: charged(fee, discount),
    taxable: settings.taxDomains,
  } satisfies Invoices.Line;
});

/** What a renewal of a domain costs: its years, its extras during them, and a fee if it has expired. */
const domainLines = Effect.fnUntraced(function* (
  domain: Domains.Domain,
  buyer: Pricing.Buyer,
  { amount, period, years }: { readonly amount: Amount.Amount; readonly period: Cycle.Period; readonly years: number },
) {
  const { settings } = yield* Office;
  const { discount, wording } = buyer;
  const { extras, id, name, nextDue, status } = domain;
  const late = yield* Domains.lateTerms(domain, buyer);
  const stage = Array.findFirst(late, (term) => term.stage === status && term.fee > 0);
  const kept = Array.filter(
    extras,
    ({ endsOn, recurringAmount, status: state }) =>
      state === "active" && Predicate.isNull(endsOn) && recurringAmount > 0,
  );
  const extraLines = yield* Effect.forEach(
    kept,
    Effect.fnUntraced(function* ({ extra, id: domainExtraId, recurringAmount }) {
      const open = yield* Invoices.uninvoiced({ domainExtraId }, nextDue, [period]);
      return yield* Effect.forEach(open, () =>
        Effect.map(
          Pricing.extraLine(wording, { extra, name, period }, Amount.times(due(recurringAmount, discount), years)),
          (line) => ({ ...line, domainExtraId }),
        ),
      );
    }),
  );
  const lines: ReadonlyArray<Invoices.Line> = [
    {
      kind: "domain_renew",
      domainId: id,
      description: wording.messages.invoice.renewal(wording.format.host(name), wording.format.count(years)),
      amount,
      taxable: settings.taxDomains,
      period,
    },
    ...Array.flatten(extraLines),
    ...(Option.isSome(stage) ? [yield* lateLine(domain, stage.value, buyer)] : []),
  ];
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
  const { settings, today } = yield* Office;
  const wording = yield* accountWording;
  if (customer.status === "closed") return;
  const buyer = yield* Pricing.buyerOf(customer);
  const last = CalendarDate.addDays(today, settings.invoiceDaysBefore);
  // Nothing more is billed once the end of a service was asked for.
  const goesOn = { status: { in: [...LiveServiceStatus.literals] }, NOT: { cancelRequests: { done: false } } };

  const services = yield* read.query.services.findMany({
    where: { customerId: customer.id, nextInvoice: { lte: last }, ...goesOn },
    orderBy: { id: "asc" },
  });
  const renewed = yield* Effect.forEach(services, (service) =>
    Effect.map(serviceLines(service, buyer, last), (lines): Renewed => ({ about: service.id, lines })),
  );

  const addons = yield* read.query.serviceAddons.findMany({
    where: {
      nextInvoice: { lte: last },
      status: { in: [...LiveServiceStatus.literals] },
      service: { customerId: customer.id, ...goesOn },
    },
    with: { service: { columns: { domain: true } } },
    orderBy: { id: "asc" },
  });
  const added = yield* Effect.forEach(
    addons,
    Effect.fnUntraced(function* ({
      id,
      name,
      nextDue,
      nextInvoice,
      cycle,
      anchorDay,
      recurringAmount,
      taxable,
      service,
      serviceId,
    }) {
      if (Predicate.isNull(nextInvoice)) return { about: serviceId, lines: [] };
      const periods = periodsUntil(last, nextInvoice, (start) => Cycle.next(cycle, start, anchorDay));
      yield* Services.updateAddon(id, { nextInvoice: endOf(periods, nextInvoice) });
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
      nextInvoice: { lte: last },
      // Who wants a domain back from redemption has to say so, as that costs much more.
      status: { in: ["active", "grace"] },
    },
    with: Domains.withExtras,
    orderBy: { id: "asc" },
  });
  const kept = yield* Effect.forEach(
    domains,
    Effect.fnUntraced(function* (domain) {
      const { id, nextDue, nextInvoice: start, recurringAmount, years } = domain;
      const end = CalendarDate.addYears(start, years);
      yield* Domains.update(id, { nextInvoice: end });
      const open = yield* Invoices.uninvoiced({ domainId: id }, nextDue, [{ start, end }]);
      const lines = yield* Effect.forEach(open, (period) =>
        domainLines(domain, buyer, { amount: due(recurringAmount, buyer.discount), period, years }),
      );
      return { about: id, lines: Array.flatten(lines) };
    }),
  );

  const all: ReadonlyArray<Renewed> = [...renewed, ...added, ...kept];
  const { separateInvoices } = yield* termsOf(customer);
  const invoices = separateInvoices ? Record.values(Array.groupBy(all, Struct.get("about"))) : [all];
  yield* Effect.forEach(invoices, (parts) => raise(Array.flatMap(parts, Struct.get("lines"))), { discard: true });
}).pipe(Effect.withSpan("Renewals.invoice"));

/** What a line for a domain or one of its extras says, for another invoice. */
const again = ({ domainExtraId, domainId, ...item }: Invoices.Item): Option.Option<Invoices.Line> => {
  const { amount, description, kind, periodEnd, periodStart, taxable } = item;
  const period =
    Predicate.isNull(periodStart) || Predicate.isNull(periodEnd) ? undefined : { start: periodStart, end: periodEnd };
  const content = { amount, description, taxable, period };
  if (kind === "domain_renew" && Predicate.isNotNull(domainId)) return Option.some({ kind, domainId, ...content });
  return kind === "domain_extra" && Predicate.isNotNull(domainExtraId)
    ? Option.some({ kind, domainExtraId, ...content })
    : Option.none();
};

/** Brings a domain into a stage after its expiry. A renewal that is not paid yet is billed anew, with the fee of the stage. */
const enter = Effect.fnUntraced(function* (domain: Domains.Domain, term: LateTerm, buyer: Pricing.Buyer) {
  yield* Domains.update(domain.id, { status: term.stage });
  if (term.fee === 0) return;
  const { today } = yield* Office;
  const open = yield* Domains.unpaidRenewals(domain);
  const lines = Array.getSomes(Array.map(open, again));
  if (Array.isReadonlyArrayEmpty(lines)) return;
  yield* Invoices.unbill(open);
  yield* Invoices.raise({
    lines: [...lines, yield* lateLine(domain, term, buyer)],
    due: today,
    // Nobody shall be charged for a redemption without wanting it.
    owed: term.stage === "grace",
    announce: true,
  });
});

/** Has a domain that was not renewed come to the stage that its extension has for it now, or to its end. */
export const expire = Effect.fn("Renewals.expire")(function* (id: DomainId) {
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const domain = yield* Domains.domainFrom(id);
  const { expiresOn, status } = domain;
  if (!isLiveDomain(status) || Predicate.isNull(expiresOn) || Domains.awaitsRenewal(domain)) return;
  const buyer = yield* Pricing.buyerOf(customer);
  const stage = stageAfter(yield* Domains.lateTerms(domain, buyer), CalendarDate.daysUntil(expiresOn, today));
  if (Option.isNone(stage)) yield* Domains.ended(domain, "expired");
  else if (stage.value.stage !== status) yield* enter(domain, stage.value, buyer);
});
