/** Raises the invoices for what a customer keeps: services, their add-ons and domains. */
import { Array, Effect, Option, pipe, Predicate, Record, Struct } from "effect";

import type * as Amount from "#domain/Amount";
import { costOf } from "#domain/Billables";
import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { agree, type Agreed, due, type Taxable } from "#domain/Discount";
import type { DomainId, ServiceAddonId, ServiceId } from "#domain/Ids";
import { usualDays } from "#domain/Invoices";
import type { GatewayName } from "#domain/Modules";
import type { Money } from "#domain/Money";
import * as Proration from "#domain/Proration";
import type { DueDayMove, RenewalChoice, UpcomingRenewals } from "#domain/Renewals";
import type { Renewed as Kind } from "#domain/Settings";
import { LiveDomainStatus, LiveServiceStatus } from "#domain/Vocabulary";

import * as Billables from "./Billables.ts";
import { Database } from "./database/Database.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import * as Ledger from "./Ledger.ts";
import { Account, accountWording, among, auditAccount, known, Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import { ofProduct } from "./Reference.ts";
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

/** Something that is paid for again and again, as far as its periods follow from it. */
interface Repeated {
  readonly what: Invoices.Renewable;
  readonly kind: Kind;
  /** The first day that nobody was invoiced for yet. */
  readonly start: CalendarDate.CalendarDate | null;
  readonly next: (start: CalendarDate.CalendarDate) => Option.Option<CalendarDate.CalendarDate>;
}

const repeated = (
  what: Invoices.Renewable,
  { anchorDay, cycle, nextInvoice }: Pick<Services.Service, "anchorDay" | "cycle" | "nextInvoice">,
): Option.Option<Repeated> =>
  Cycle.isRecurring(cycle)
    ? Option.some({ what, kind: cycle, start: nextInvoice, next: (start) => Cycle.next(cycle, start, anchorDay) })
    : Option.none();

const repeatedDomain = ({ id, nextInvoice, years }: Domains.Domain): Repeated => ({
  what: { domainId: id },
  kind: "domains",
  start: nextInvoice,
  next: (start) => Option.some(CalendarDate.addYears(start, years)),
});

/** The periods to invoice today. If that is the rule, there is one at a time, and none while one is unpaid. */
const periodsToday = Effect.fnUntraced(function* ({ kind, next, start, what }: Repeated) {
  const { settings } = yield* Office;
  const last = yield* horizon;
  const periods = Predicate.isNull(start) ? [] : periodsUntil(last(kind), start, next);
  if (!settings.onlyOneUnpaid || !Array.isReadonlyArrayNonEmpty(periods)) return periods;
  return (yield* Invoices.isOwed(what)) ? [] : Array.take(periods, 1);
});

/** The next period, however far away it is. Nobody has to pay two in advance because of a mistake. */
const nextPeriod = Effect.fnUntraced(function* ({ next, start, what }: Repeated) {
  if (yield* Invoices.isOwed(what)) return yield* Ledger.refuse("invoice_renewal_exists");
  return Predicate.isNull(start) ? [] : periodsUntil(start, start, next);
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

/** Everything that goes on until somebody ends it. */
const kept = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  // Nothing more is billed once the end of a service was asked for.
  const goesOn = { status: { in: [...LiveServiceStatus.literals] }, NOT: { cancelRequests: { done: false } } };
  return {
    services: yield* read.query.services.findMany({
      where: { customerId: customer.id, ...goesOn },
      with: { product: { columns: { ...ofProduct.columns, taxable: true } } },
      orderBy: { id: "asc" },
    }),
    addons: yield* read.query.serviceAddons.findMany({
      where: {
        status: { in: [...LiveServiceStatus.literals] },
        service: { customerId: customer.id, ...goesOn },
      },
      with: { service: { columns: { domain: true } } },
      orderBy: { id: "asc" },
    }),
    domains: yield* read.query.domains.findMany({
      where: { customerId: customer.id, status: { in: [...LiveDomainStatus.literals] } },
      orderBy: { id: "asc" },
    }),
  };
});
type Kept = Effect.Success<typeof kept>;

const serviceLines = Effect.fnUntraced(function* (
  service: Services.Service,
  buyer: Pricing.Buyer,
  periods: Array.NonEmptyReadonlyArray<Cycle.Period>,
) {
  const wording = yield* accountWording;
  const product = yield* known(Pricing.findProduct(service.productId, buyer.currency));
  // What waits for payment was priced for the period that ends now.
  yield* Upgrades.withdraw(service.id);
  const first = yield* Upgrades.nextRenewal(service.id);
  const name = Pricing.named(wording, wording.translate(product.name), service.domain);
  yield* Services.update(service.id, { nextInvoice: Array.lastNonEmpty(periods).end });
  const open = yield* Invoices.uninvoiced({ serviceId: service.id }, service.nextDue, periods);
  return yield* Effect.forEach(open, (period, index) =>
    Effect.map(agreedPrice(service, product, buyer, first + index), (agreed): Invoices.Line => ({
      kind: "service",
      serviceId: service.id,
      description: Pricing.during(wording, name, period),
      amount: due(agreed, buyer.terms, product),
      taxable: product.taxable,
      period,
    })),
  );
});

const addonLines = Effect.fnUntraced(function* (
  { id, name, nextDue, recurringAmount, service, taxable }: Kept["addons"][number],
  buyer: Pricing.Buyer,
  periods: Array.NonEmptyReadonlyArray<Cycle.Period>,
) {
  const wording = yield* accountWording;
  yield* Services.updateAddon(id, { nextInvoice: Array.lastNonEmpty(periods).end });
  const open = yield* Invoices.uninvoiced({ serviceAddonId: id }, nextDue, periods);
  return Array.map(open, (period): Invoices.Line => ({
    kind: "addon",
    serviceAddonId: id,
    description: Pricing.during(wording, Pricing.named(wording, wording.translate(name), service.domain), period),
    amount: due(recurringAmount, buyer.terms, { taxable }),
    taxable,
    period,
  }));
});

const domainLines = Effect.fnUntraced(function* (
  { id, name, nextDue, recurringAmount, years }: Domains.Domain,
  buyer: Pricing.Buyer,
  periods: Array.NonEmptyReadonlyArray<Cycle.Period>,
) {
  const { settings } = yield* Office;
  const { format, messages } = yield* accountWording;
  const taxed = { taxable: settings.taxDomains };
  yield* Domains.update(id, { nextInvoice: Array.lastNonEmpty(periods).end });
  const open = yield* Invoices.uninvoiced({ domainId: id }, nextDue, periods);
  return Array.map(open, (period): Invoices.Line => ({
    kind: "domain_renew",
    domainId: id,
    description: messages.invoice.renewal(format.host(name), format.count(years)),
    amount: due(recurringAmount, buyer.terms, taxed),
    ...taxed,
    period,
  }));
});

/** The lines of an invoice to be raised, and how it is paid. */
interface Bill {
  readonly lines: Array.NonEmptyReadonlyArray<Invoices.Line>;
  readonly gateway: GatewayName | undefined;
}

/**
 * Invoices the periods that are chosen of everything and what else there is
 * to invoice: together, or each service with its add-ons and each domain by
 * itself.
 */
const renew = Effect.fnUntraced(function* <E, R>(
  { addons, domains, services }: Kept,
  choose: (repeated: Repeated) => Effect.Effect<ReadonlyArray<Cycle.Period>, E, R>,
  others: ReadonlyArray<Invoices.Line>,
) {
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const buyer = yield* Pricing.buyerOf(customer);
  const { separateInvoices } = yield* termsOf(customer);

  const renewal = Effect.fnUntraced(function* <F, S>(
    about: DomainId | ServiceId,
    of: Option.Option<Repeated>,
    bill: (periods: Array.NonEmptyReadonlyArray<Cycle.Period>) => Effect.Effect<ReadonlyArray<Invoices.Line>, F, S>,
  ) {
    const periods = Option.isNone(of) ? [] : yield* choose(of.value);
    return { about, lines: Array.isReadonlyArrayNonEmpty(periods) ? yield* bill(periods) : [] };
  });
  const renewed = [
    ...(yield* Effect.forEach(services, (service) =>
      renewal(service.id, repeated({ serviceId: service.id }, service), (periods) =>
        serviceLines(service, buyer, periods),
      ),
    )),
    ...(yield* Effect.forEach(addons, (addon) =>
      renewal(addon.serviceId, repeated({ serviceAddonId: addon.id }, addon), (periods) =>
        addonLines(addon, buyer, periods),
      ),
    )),
    ...(yield* Effect.forEach(domains, (domain) =>
      renewal(domain.id, Option.some(repeatedDomain(domain)), (periods) => domainLines(domain, buyer, periods)),
    )),
  ];

  /** The way to pay of the services on a bill, if they agree on one. */
  const wayOf = (part: ReadonlyArray<(typeof renewed)[number]>) => {
    const ways = pipe(
      part,
      Array.filter(({ lines }) => Array.isReadonlyArrayNonEmpty(lines)),
      Array.flatMap(({ about }) => Array.filter(services, ({ id }) => id === about)),
      Array.map(Struct.get("gateway")),
      Array.dedupe,
    );
    return ways.length === 1 ? (ways[0] ?? undefined) : undefined;
  };
  const parts = separateInvoices ? Record.values(Array.groupBy(renewed, Struct.get("about"))) : [renewed];
  const renewals = Array.map(parts, (part) => ({
    lines: Array.flatMap(part, Struct.get("lines")),
    gateway: wayOf(part),
  }));
  const bills = Array.flatMap(
    separateInvoices
      ? [...renewals, { lines: others, gateway: undefined }]
      : [{ lines: [...Array.flatMap(renewals, Struct.get("lines")), ...others], gateway: renewals[0]?.gateway }],
    ({ gateway, lines }): ReadonlyArray<Bill> => (Array.isReadonlyArrayNonEmpty(lines) ? [{ gateway, lines }] : []),
  );
  if (!Array.isReadonlyArrayNonEmpty(bills)) return [];
  const [next, ...more] = bills;
  const opening: Bill = { ...next, lines: [...next.lines, ...(yield* Billables.forNextInvoice)] };
  return yield* Effect.forEach([opening, ...more], ({ gateway, lines }) =>
    Invoices.raise({
      lines,
      gateway,
      due: pipe(
        lines,
        // What is not renewed has no day of its own.
        Array.map(({ period }) => period?.start ?? CalendarDate.addDays(today, usualDays)),
        (starts) => Array.reduce(starts, starts[0], CalendarDate.min),
      ),
      owed: true,
      announce: true,
    }),
  );
});

/** Invoices everything of the customer that is to be renewed soon, and what else is planned for today. */
export const invoice = Effect.gen(function* () {
  const { customer } = yield* Account;
  if (customer.status === "closed") return [];
  const { domains, ...rest } = yield* kept;
  return yield* renew(
    { ...rest, domains: Array.filter(domains, Struct.get("autoRenew")) },
    periodsToday,
    yield* Billables.dueToday,
  );
}).pipe(Effect.withSpan("Renewals.invoice"));

/** Staff who ask for an invoice are told if there is none. */
const atLeastOne = (invoices: ReadonlyArray<Ledger.Invoice>) =>
  Array.isReadonlyArrayNonEmpty(invoices) ? Effect.void : Ledger.refuse("nothing_to_invoice");

/** What the daily work would invoice today, at once. */
export const invoiceDue = Effect.flatMap(invoice, atLeastOne).pipe(Effect.withSpan("Renewals.invoiceDue"));

/** Invoices the next period of what is chosen, however far away it is, and other things once, whatever is planned. */
export const invoiceAhead = Effect.fn("Renewals.invoiceAhead")(function* (chosen: RenewalChoice) {
  const { addons, domains, services } = yield* kept;
  const invoices = yield* renew(
    {
      services: yield* Effect.forEach(chosen.services, (id) => among(services, id)),
      addons: yield* Effect.forEach(chosen.addons, (id) => among(addons, id)),
      domains: yield* Effect.forEach(chosen.domains, (id) => among(domains, id)),
    },
    nextPeriod,
    Array.flatten(yield* Effect.forEach(chosen.billables, Billables.now)),
  );
  yield* atLeastOne(invoices);
});

/**
 * Invoices the days from the one that a service is paid up to until another.
 * It is due on that day from then on, as soon as the invoice is paid.
 */
export const moveDueDay = Effect.fn("Renewals.moveDueDay")(function* (id: ServiceId, { day }: DueDayMove) {
  const { customer } = yield* Account;
  const wording = yield* accountWording;
  const service = yield* Services.serviceOf(id);
  yield* Upgrades.requireChangeable(service);
  const { terms } = yield* Pricing.buyerOf(customer);
  const product = yield* known(Pricing.findProduct(service.productId, customer.currency));
  const days = Option.flatMap(Option.fromNullishOr(service.nextDue), (nextDue) =>
    Proration.until(due(service.recurringAmount, terms, product), service.cycle, nextDue, service.anchorDay, day),
  );
  if (Option.isNone(days)) return yield* Ledger.refuse("due_day_out_of_reach");
  const { amount, period } = days.value;
  yield* Upgrades.withdraw(id);
  yield* Services.update(id, { nextInvoice: day });
  const raised = yield* Invoices.raise({
    lines: [
      {
        kind: "service",
        moves: true,
        serviceId: id,
        description: Pricing.during(
          wording,
          Pricing.named(wording, wording.translate(product.name), service.domain),
          period,
        ),
        amount,
        taxable: product.taxable,
        period,
      },
    ],
    due: period.start,
    owed: true,
    announce: true,
  });
  yield* auditAccount({ _tag: "DueDayMoved", ...(yield* Services.reference(service)), due: day });
  return raised.id;
});

/** What the customer keeps, when it is renewed next, and what that costs. */
export const upcoming = Effect.gen(function* () {
  const { read } = yield* Database;
  const { currency, customer } = yield* Account;
  const { settings } = yield* Office;
  const { terms } = yield* Pricing.buyerOf(customer);
  const money = (amount: Amount.Amount): Money => ({ amount, currency: Struct.pick(currency, ["code", "decimals"]) });
  const { addons, domains, services } = yield* kept;
  const owed = yield* read.query.invoiceItems.findMany({
    where: { ...Invoices.unpaid, invoice: { ...Invoices.unpaid.invoice, customerId: customer.id } },
    columns: { serviceId: true, serviceAddonId: true, domainId: true },
  });
  const billables = yield* read.query.billables.findMany({
    where: { customerId: customer.id, plan: { isNotNull: true } },
    orderBy: { id: "asc" },
  });
  const isOwed = (id: DomainId | ServiceAddonId | ServiceId) =>
    Array.some(
      owed,
      ({ domainId, serviceAddonId, serviceId }) => domainId === id || serviceAddonId === id || serviceId === id,
    );
  const next = (
    id: DomainId | ServiceAddonId | ServiceId,
    begins: CalendarDate.CalendarDate,
    recurringAmount: Agreed,
    what: Taxable,
  ) => ({ begins, price: money(due(recurringAmount, terms, what)), isOwed: isOwed(id) });
  return {
    services: Array.flatMap(services, ({ cycle, domain, id, nextInvoice, product, recurringAmount }) =>
      Predicate.isNull(nextInvoice) || !Cycle.isRecurring(cycle)
        ? []
        : [{ id, domain, product: product.name, cycle, ...next(id, nextInvoice, recurringAmount, product) }],
    ),
    addons: Array.flatMap(addons, ({ cycle, id, name, nextInvoice, recurringAmount, service: { domain }, taxable }) =>
      Predicate.isNull(nextInvoice) || !Cycle.isRecurring(cycle)
        ? []
        : [{ id, name, domain, cycle, ...next(id, nextInvoice, recurringAmount, { taxable }) }],
    ),
    domains: Array.map(domains, ({ id, name, nextInvoice, recurringAmount, years }) => ({
      id,
      name,
      years,
      ...next(id, nextInvoice, recurringAmount, { taxable: settings.taxDomains }),
    })),
    billables: Array.map(billables, ({ description, id, worth }) => ({ id, description, cost: money(costOf(worth)) })),
  } satisfies UpcomingRenewals;
}).pipe(Effect.withSpan("Renewals.upcoming"));
