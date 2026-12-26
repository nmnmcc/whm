/**
 * Raises the invoices for what a customer keeps: services, their add-ons and
 * domains. Customers can also renew domains and services in an order.
 */
import { Array, Effect, HashMap, Option, Order, pipe, Predicate, Record, Result, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { type BillableInput, costOf, type PlanInput } from "#domain/Billables";
import * as CalendarDate from "#domain/CalendarDate";
import type { Cart } from "#domain/Cart";
import * as Cycle from "#domain/Cycle";
import { agree, type Agreed, charged, due, type Taxable } from "#domain/Discount";
import type { Renewable, RenewableFilter } from "#domain/Domains";
import { Refused } from "#domain/Errors";
import { daysOf, type LateTerm, stageAfter, usualPeriods } from "#domain/Extensions";
import { type BillableId, CustomerId, type DomainId, type ServiceId } from "#domain/Ids";
import { type DueInvoicing, usualDays } from "#domain/Invoices";
import type { GatewayName } from "#domain/Modules";
import type { Money } from "#domain/Money";
import type { LatePhase } from "#domain/OwnDomains";
import { pageOf, size } from "#domain/Page";
import * as Proration from "#domain/Proration";
import type {
  DueDayMove,
  DueDayQuote,
  Movable,
  RenewalChoice,
  RenewalFilter,
  RenewalOffer,
  UpcomingRenewals,
} from "#domain/Renewals";
import { type Renewed as Kind, renewedAs } from "#domain/Settings";
import * as Tax from "#domain/Tax";
import {
  BilledServiceStatus,
  type Invoicing,
  isBilledService,
  isLiveDomain,
  LiveDomainStatus,
} from "#domain/Vocabulary";
import { during, named } from "#localization/Counted";

import * as Billables from "./Billables.ts";
import { Database } from "./database/Database.ts";
import { given, matching, searchable } from "./database/Search.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import * as Ledger from "./Ledger.ts";
import * as Mergers from "./Mergers.ts";
import * as Metering from "./Metering.ts";
import {
  Account,
  accountMoney,
  accountWording,
  among,
  asked,
  auditAccount,
  inquiry,
  known,
  ofAccount,
  Office,
  operation,
  withAccount,
} from "./Operation.ts";
import * as PlannedChanges from "./PlannedChanges.ts";
import { agreedFor, type Planned, plannedFor, withPlanned } from "./PlannedPrices.ts";
import * as Postponements from "./Postponements.ts";
import * as Pricing from "./Pricing.ts";
import * as Reach from "./Reach.ts";
import { itemName, itemTaxable, ofProduct, ofService, serviceName } from "./Reference.ts";
import * as Services from "./Services.ts";
import * as Several from "./Several.ts";
import { termsOf } from "./Terms.ts";
import * as Upgrades from "./Upgrades.ts";

/** The periods that begin up to a day. There is more than one if the daily work has not run for long. */
export const periodsUntil = (
  last: CalendarDate.CalendarDate,
  start: CalendarDate.CalendarDate,
  next: (start: CalendarDate.CalendarDate) => Option.Option<CalendarDate.CalendarDate>,
): ReadonlyArray<Cycle.Period> =>
  Array.unfold(start, (from: CalendarDate.CalendarDate) =>
    from > last
      ? Option.none()
      : Option.map(next(from), (end) => [{ start: from, end } satisfies Cycle.Period, end] as const),
  );

/** How many days before a period begins its invoice is issued. It differs between what is paid monthly or yearly. */
const lead = Effect.map(
  Office,
  ({ settings: { domainsDueBefore, invoiceDaysBefore } }) =>
    (kind: Kind) =>
      // A domain is due some days before it expires, and so invoiced as much earlier.
      invoiceDaysBefore[kind] + (kind === "domains" ? domainsDueBefore : 0),
);

/** The last day on which a period may begin for which the customer gets an invoice today. */
export const horizon = Effect.gen(function* () {
  const { today } = yield* Office;
  const days = yield* lead;
  return (kind: Kind) => CalendarDate.addDays(today, days(kind));
});

/**
 * The day on which an account gets the invoice for a period. What should have been before is issued next, or when staff
 * have said.
 */
const invoiceDays = Effect.fnUntraced(function* (ids: ReadonlyArray<CustomerId>) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const days = yield* lead;
  const postponed = yield* read.query.postponements.findMany({
    columns: { ...Postponements.ofPostponements.columns, customerId: true },
    where: { customerId: { in: [...ids] } },
  });
  return (id: CustomerId) => {
    const own = Array.filter(postponed, ({ customerId }) => customerId === id);
    const from = Postponements.movedBy(own, "invoice")(today);
    return (kind: Kind, start: CalendarDate.CalendarDate) =>
      CalendarDate.max(from, CalendarDate.addDays(start, -days(kind)));
  };
});

export const invoicedOn = Effect.gen(function* () {
  const { customer } = yield* Account;
  return (yield* invoiceDays([customer.id]))(customer.id);
});

/** The last day on which a period can begin that is billed, before any of some days on which billing stops. */
export const lastStart = (limits: ReadonlyArray<CalendarDate.CalendarDate | null>, last: CalendarDate.CalendarDate) =>
  Array.reduce(Array.filter(limits, Predicate.isNotNull), last, (soonest, day) =>
    CalendarDate.min(soonest, CalendarDate.addDays(day, -1)),
  );

/** Something that is paid for again and again, as far as its periods follow from it. */
export interface Repeated {
  readonly what: Invoices.Renewable;
  readonly kind: Kind;
  /** The first day that nobody was invoiced for yet. */
  readonly start: CalendarDate.CalendarDate | null;
  readonly next: (start: CalendarDate.CalendarDate) => Option.Option<CalendarDate.CalendarDate>;
  /** Days from which on nothing is billed any more. */
  readonly limits: ReadonlyArray<CalendarDate.CalendarDate | null>;
}

/** A service is billed until it has run its periods, or until its last day. */
export const repeated = Effect.fnUntraced(function* (service: Upgrades.Renewed) {
  const { anchorDay, completesOn, cycle, id, nextInvoice } = service;
  if (!Cycle.isRecurring(cycle)) return Option.none<Repeated>();
  return Option.some<Repeated>({
    what: { serviceId: id },
    kind: renewedAs(cycle),
    start: nextInvoice,
    next: (start) => Cycle.next(cycle, start, anchorDay),
    limits: [completesOn, yield* Services.lastDayOf(service)],
  });
});

export const repeatedDomain = ({ id, nextInvoice, years }: Domains.Domain): Repeated => ({
  what: { domainId: id },
  kind: "domains",
  start: nextInvoice,
  next: (start) => Option.some(CalendarDate.addYears(start, years)),
  limits: [],
});

/** The periods to invoice today. If that is the rule, there is one at a time, and none while one is unpaid. */
const periodsToday = Effect.fnUntraced(function* ({ kind, limits, next, start, what }: Repeated) {
  const { settings } = yield* Office;
  const last = yield* horizon;
  const periods = Predicate.isNull(start) ? [] : periodsUntil(lastStart(limits, last(kind)), start, next);
  if (!settings.onlyOneUnpaid || !Array.isReadonlyArrayNonEmpty(periods)) return periods;
  return (yield* Invoices.isOwed(what)) ? [] : Array.take(periods, 1);
});

/**
 * The customers of services that are to get another plan or term with a renewal which is invoiced today. How early that
 * is, and until when they are billed, is as it is with the new plan.
 */
export const billedAnew = Effect.gen(function* () {
  const { read } = yield* Database;
  const services = yield* read.query.services.findMany({
    where: { status: { in: [...BilledServiceStatus.literals] }, upgrades: PlannedChanges.isPlanned },
  });
  const found = yield* Effect.forEach(
    yield* Upgrades.asRenewed(services),
    Effect.fnUntraced(function* (service) {
      const of = yield* ofAccount(service.customerId)(repeated(service));
      const periods = Option.isNone(of) ? [] : yield* periodsToday(of.value);
      return Array.isReadonlyArrayNonEmpty(periods) ? [service.customerId] : [];
    }),
  );
  return Array.dedupe(Array.flatten(found));
});

/** The next period, however far away it is. Nobody has to pay two in advance because of a mistake. */
const nextPeriod = Effect.fnUntraced(function* ({ limits, next, start, what }: Repeated) {
  if (yield* Invoices.isOwed(what)) return yield* Ledger.refuse("invoice_renewal_exists");
  return Predicate.isNull(start) ? [] : periodsUntil(lastStart(limits, start), start, next);
});

/** What decides what a renewal of a service costs, beside the service. */
interface Renewing {
  readonly product: Pricing.Product | undefined;
  readonly buyer: Pricing.Buyer;
  readonly planned: Planned | null;
  /** Which renewal it is, and the day on which its period begins. */
  readonly renewal: number;
  readonly start: CalendarDate.CalendarDate;
}

/**
 * What a renewal of a service costs: what was agreed, until the day of a
 * planned change of its price or the end of its promotion. The new or the
 * regular price is agreed from then on.
 */
const agreedPrice = Effect.fnUntraced(function* (
  service: Upgrades.Renewed,
  { buyer, planned, product, renewal, start }: Renewing,
) {
  const price = agreedFor(service.recurringAmount, planned, start);
  const agreed = { price, isNew: price !== service.recurringAmount };
  if (agreed.isNew || product === undefined || Predicate.isNull(service.promotionId)) return agreed;
  const listed = yield* Pricing.list(product, buyer, { ...service, has: service.choices }).pipe(
    Effect.asSome,
    // The product is not sold like this any more.
    Effect.catchTag("Refused", () => Effect.succeedNone),
  );
  if (Option.isNone(listed)) return agreed;
  const { price: regular, lowered } = yield* Pricing.renewalOf(
    service.promotionId,
    product,
    listed.value,
    renewal,
    buyer,
  );
  return lowered ? agreed : { price: agree(regular), isNew: true };
});

const productOf = ({ productId }: Pick<Services.Service, "productId">, { currency }: Pricing.Buyer) =>
  Predicate.isNull(productId) ? Effect.undefined : known(Pricing.findProduct(productId, currency));

/** A line that bills a service for a period, with the price that is agreed from then on. */
interface Renewal {
  readonly service: Upgrades.Renewed;
  readonly price: Agreed;
  readonly isNew: boolean;
  readonly line: Invoices.Line & { readonly period: Cycle.Period };
}

/** Prices periods of a service that follow each other, up to the day on which it ends, if there is one. */
export const pricedPeriods = Effect.fnUntraced(function* (
  service: Upgrades.Renewed,
  buyer: Pricing.Buyer,
  periods: ReadonlyArray<Cycle.Period>,
  endsOn: CalendarDate.CalendarDate | null,
) {
  const { wording } = buyer;
  const { custom } = service;
  const product = yield* productOf(service, buyer);
  const first = yield* Upgrades.nextRenewal(service.id);
  // What was planned for its price is about the plan that it has now.
  const planned = Predicate.isNull(service.changesOn) ? ((yield* plannedFor({ serviceId: service.id })) ?? null) : null;
  const item = { custom, product: product ?? null };
  const name = named(wording, wording.translate(itemName(item)), service);
  const { taxable } = itemTaxable(item);
  return yield* Effect.forEach(periods, (period, index) =>
    Effect.map(
      agreedPrice(service, { product, buyer, planned, renewal: first + index, start: period.start }),
      ({ isNew, price }): Renewal => {
        const full = due(price, buyer.terms, { taxable });
        // Nobody pays for days on which there is no service any more.
        const isCut = Predicate.isNotNull(endsOn) && endsOn < period.end;
        const paidFor = isCut ? { start: period.start, end: endsOn } : period;
        const amount = isCut ? Proration.before(full, period, endsOn) : full;
        const share = { price: full, days: Cycle.daysOf(paidFor), of: Cycle.daysOf(period), amount };
        return {
          service,
          price,
          isNew,
          line: {
            kind: "service",
            serviceId: service.id,
            description: during(wording, name, paidFor),
            amount,
            taxable,
            period: paidFor,
            parts: Proration.explained(Proration.named(name, [share])),
          },
        };
      },
    ),
  );
});

/** Keeps the prices that are agreed from now on. */
const keepPrices = (renewals: ReadonlyArray<Renewal>) =>
  Effect.forEach(
    Array.filter(renewals, ({ isNew }) => isNew),
    ({ price, service }) => Upgrades.agreeOn(service, price),
    { discard: true },
  );

/** The fee for renewing a domain in a stage after its expiry. */
const lateLine = Effect.fnUntraced(function* (
  { id, name }: Domains.Domain,
  { fee, stage }: LateTerm,
  { terms, wording }: Pricing.Buyer,
) {
  const { settings } = yield* Office;
  return {
    kind: "domain_late",
    domainId: id,
    description: wording.messages.invoice.late[stage](wording.format.host(name)),
    amount: charged(fee, terms, { taxable: settings.taxDomains }),
    taxable: settings.taxDomains,
  } satisfies Invoices.Line;
});

/** The extras of a domain with the time that they are billed for already, perhaps apart from their domain. */
export const withBilled = (which: "any" | "paid") => ({
  extras: {
    ...Domains.withExtras.extras,
    with: {
      lines: {
        columns: { periodStart: true, periodEnd: true } as const,
        where: {
          OR: [Invoices.settled, ...(which === "any" ? [Invoices.unpaid] : [])],
        },
      },
    },
  },
});

export interface Billed extends Domains.Domain {
  readonly extras: ReadonlyArray<Domains.Extra & { readonly lines: Parameters<typeof Invoices.paidThrough>[1] }>;
}

interface Term {
  readonly amount: Amount.Amount;
  readonly period: Cycle.Period;
  readonly years: number;
}

/**
 * What is charged for renewing a domain after its expiry. Once a renewal is
 * paid the fee is too, although the registrar may still be busy with it.
 */
const feeNow = (domain: Domains.Domain, extension: Pricing.OfferedExtension) =>
  Domains.awaitsRenewal(domain)
    ? Effect.succeedNone
    : Effect.map(
        Domains.lateTerms(domain, extension),
        Array.findFirst(({ fee, stage }) => stage === domain.status && fee > 0),
      );

/** What a renewal of a domain costs: its years, its extras during them, and a fee if it has expired. */
export const domainLines = Effect.fnUntraced(function* (
  domain: Billed,
  extension: Pricing.OfferedExtension,
  buyer: Pricing.Buyer,
  { amount, period, years }: Term,
) {
  const { settings } = yield* Office;
  const { terms, wording } = buyer;
  const taxed = { taxable: settings.taxDomains };
  const { extras, id, name } = domain;
  const late = yield* feeNow(domain, extension);
  const kept = Array.filter(
    extras,
    ({ endsOn, recurringAmount, status: state }) =>
      state === "active" && Predicate.isNull(endsOn) && recurringAmount > 0,
  );
  const extraLines = yield* Effect.forEach(
    kept,
    Effect.fnUntraced(function* ({ extra, id: domainExtraId, lines: billed, recurringAmount }) {
      const start = Invoices.paidThrough(period.start, billed);
      const open = Domains.yearsOwed(start, period.end);
      if (open <= 0) return [];
      const line = yield* Pricing.extraLine(
        wording,
        { extra, name, period: { start, end: period.end } },
        Amount.times(due(recurringAmount, terms, taxed), open),
      );
      return [{ ...line, domainExtraId }];
    }),
  );
  const lines: ReadonlyArray<Invoices.Line> = [
    {
      kind: "domain_renew",
      domainId: id,
      description: wording.messages.invoice.renewal(wording.format.host(name), wording.format.count(years)),
      amount,
      ...taxed,
      period,
    },
    ...Array.flatten(extraLines),
    ...(Option.isSome(late) ? [yield* lateLine(domain, late.value, buyer)] : []),
  ];
  return lines;
});

/** The extensions of some domains, found at once. */
export const extensionsOf = Effect.fnUntraced(function* (domains: ReadonlyArray<Domains.Domain>, buyer: Pricing.Buyer) {
  const found = yield* Pricing.findExtensions(buyer, Array.map(domains, Struct.get("extension")));
  return ({ extension }: Domains.Domain) =>
    known(Effect.succeed(Option.getOrUndefined(Array.findFirst(found, ({ tld }) => tld === extension))));
});

/** Nobody pays further ahead, as no registry registers a domain for longer. */
const mostYears = 10;

/**
 * For how many years the customer of a domain can renew it today at what
 * price, or from when on. There are none if it is too late, or if nobody has
 * ever said what it costs.
 */
export const offersFor = Effect.fnUntraced(function* (
  domain: Domains.Domain,
  extension: Pricing.OfferedExtension,
  { terms }: Pricing.Buyer,
  { settings, today }: Pick<Office["Service"], "settings" | "today">,
) {
  const { expiresOn, nextDue, recurringAmount, status, years: usual } = domain;
  const taxed = { taxable: settings.taxDomains };
  const isInTime =
    status === "active" || Array.some(yield* Domains.lateTerms(domain, extension), ({ stage }) => stage === status);
  // The price list says nothing about a name for which the registry wants more.
  const prices = Predicate.isNull(domain.premium) ? extension.prices : [];
  const listed = Array.flatMap(prices, ({ renew, years }) =>
    Predicate.isNull(renew) ? [] : [{ years, amount: charged(renew, terms, taxed) }],
  );
  // Where nothing is listed, what was agreed holds.
  const agreed = recurringAmount === 0 ? [] : [{ years: usual, amount: due(recurringAmount, terms, taxed) }];
  const all = !isInTime ? [] : Array.isReadonlyArrayNonEmpty(listed) ? listed : agreed;
  if (!Array.isReadonlyArrayNonEmpty(all)) return { from: null, offers: [] };
  const daysBefore = extension.renewDaysBefore ?? usualPeriods(extension.tld).renewDaysBefore;
  const begins = [
    CalendarDate.addYears(nextDue, all[0].years - mostYears),
    ...(daysBefore === undefined
      ? []
      : [CalendarDate.addDays(CalendarDate.max(expiresOn ?? nextDue, nextDue), 0 - daysBefore)]),
  ];
  const from = Array.reduce(begins, today, CalendarDate.max);
  return from > today
    ? { from, offers: [] }
    : {
        from: null,
        offers: Array.filter(
          all,
          ({ years }) => CalendarDate.addYears(nextDue, years) <= CalendarDate.addYears(today, mostYears),
        ),
      };
});

const termFrom = ({ nextDue: start }: Domains.Domain, { amount, years }: Pick<Term, "amount" | "years">): Term => ({
  amount,
  years,
  period: { start, end: CalendarDate.addYears(start, years) },
});

/** What the next term of a domain costs a buyer, with all that is renewed together with it. */
const nextLines = Effect.fnUntraced(function* (
  domain: Billed & { readonly planned: Planned | null },
  extension: Pricing.OfferedExtension,
  buyer: Pricing.Buyer,
) {
  const { settings } = yield* Office;
  const { nextDue, planned, recurringAmount, years } = domain;
  const agreed = agreedFor(recurringAmount, planned, nextDue);
  const amount = due(agreed, buyer.terms, { taxable: settings.taxDomains });
  return yield* domainLines(domain, extension, buyer, termFrom(domain, { amount, years }));
});

const totalFor = ({ taxes }: Pricing.Buyer, lines: ReadonlyArray<Invoices.Line>) => Tax.compute(taxes, lines).total;

/** What the next term of a domain would cost the customer of the account if it were theirs, taxes included. */
export const costOfNext = Effect.fn("Renewals.costOfNext")(function* (id: DomainId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const domain = yield* asked(
    read.query.domains.findFirst({ where: { id }, with: { ...withBilled("paid"), ...withPlanned } }),
  );
  const buyer = yield* Pricing.buyerOf(customer);
  const extension = yield* Pricing.findExtension(buyer, domain.extension);
  return yield* accountMoney(totalFor(buyer, yield* nextLines(domain, extension, buyer)));
});

/**
 * What a domain of the account goes through after its expiry, and what a renewal costs in each stage. The first begins
 * with the day of the expiry itself.
 */
export const phases = Effect.fn("Renewals.phases")(function* (id: DomainId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const domain = yield* asked(
    read.query.domains.findFirst({
      where: { id, customerId: customer.id },
      with: { ...withBilled("paid"), ...withPlanned },
    }),
  );
  const { expiresOn, status } = domain;
  if (!isLiveDomain(status) || Predicate.isNull(expiresOn)) return [];
  const buyer = yield* Pricing.buyerOf(customer);
  const extension = yield* Pricing.findExtension(buyer, domain.extension);
  const usual = yield* nextLines({ ...domain, status: "active" }, extension, buyer);
  const costs = (lines: ReadonlyArray<Invoices.Line>) => totalFor(buyer, lines);
  const late = Array.filter(yield* Domains.lateTerms(domain, extension), ({ days }) => days > 0);
  return yield* Effect.forEach(
    late,
    Effect.fnUntraced(function* (term, index) {
      const before = daysOf(Array.take(late, index));
      const total = costs(term.fee === 0 ? usual : [...usual, yield* lateLine(domain, term, buyer)]);
      return {
        stage: term.stage,
        from: CalendarDate.addDays(expiresOn, index === 0 ? 0 : before + 1),
        until: CalendarDate.addDays(expiresOn, before + term.days),
        renewal: yield* accountMoney(costs(usual)),
        fee: yield* accountMoney(Amount.subtract(total, costs(usual))),
        total: yield* accountMoney(total),
      } satisfies LatePhase;
    }),
  );
});

/** The domains that the customer can renew, now or later, those that expire first before the others. */
export const renewable = Effect.fn("Renewals.renewable")(function* ({ domains, search }: RenewableFilter) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const office = yield* Office;
  const buyer = yield* Pricing.buyerOf(customer);
  const found = yield* read.query.domains.findMany({
    where: {
      ...(domains === undefined ? {} : { id: { in: [...domains] } }),
      customerId: customer.id,
      status: { in: [...LiveDomainStatus.literals] },
      RAW: (domain) => given(matching(search, searchable.domain(domain))),
    },
    with: withBilled("paid"),
    orderBy: { nextDue: "asc", id: "asc" },
    limit: size + 1,
  });
  const extensionOf = yield* extensionsOf(found, buyer);
  const { entries, isLast } = pageOf(found);
  const shown = yield* Effect.forEach(
    entries,
    Effect.fnUntraced(function* (domain) {
      const extension = yield* extensionOf(domain);
      const { from, offers } = yield* offersFor(domain, extension, buyer, office);
      const fee = Option.map(yield* feeNow(domain, extension), (term) =>
        charged(term.fee, buyer.terms, { taxable: office.settings.taxDomains }),
      );
      return {
        ...Struct.pick(domain, ["id", "name", "status", "expiresOn", "nextDue"]),
        from,
        offers: yield* Effect.forEach(offers, (offer) =>
          Effect.gen(function* () {
            const lines = yield* domainLines(domain, extension, buyer, termFrom(domain, offer));
            const price = yield* accountMoney(Amount.sumAll(Array.map(lines, Struct.get("amount"))));
            return { years: offer.years, price };
          }),
        ),
        fee: yield* accountMoney(Option.getOrElse(fee, () => Amount.zero)),
      } satisfies Renewable;
    }),
  );
  return {
    entries: Array.filter(shown, ({ from, offers }) => Predicate.isNotNull(from) || offers.length > 0),
    isLast,
  };
});

/** What the renewals in a cart cost. Nobody renews the domains of others. */
export const priced = Effect.fn("Renewals.priced")(function* (renewals: Cart["renewals"], buyer: Pricing.Buyer) {
  if (Array.isReadonlyArrayEmpty(renewals)) return [];
  const { read } = yield* Database;
  const office = yield* Office;
  const isReached = yield* Reach.ofDomains;
  const domains = Predicate.isNull(buyer.id)
    ? []
    : yield* read.query.domains.findMany({
        where: {
          id: { in: Array.map(renewals, Struct.get("domainId")) },
          customerId: buyer.id,
          RAW: (domain) => given(isReached(domain)),
        },
        with: withBilled("paid"),
      });
  const extensionOf = yield* extensionsOf(domains, buyer);
  return yield* Effect.forEach(
    renewals,
    Effect.fnUntraced(function* ({ domainId, years }, index) {
      const part = `renewals.${index}`;
      const domain = Array.findFirst(domains, ({ id }) => id === domainId);
      if (Option.isNone(domain)) return yield* new Refused({ rule: "domain_not_renewable", part });
      const extension = yield* extensionOf(domain.value);
      const { offers } = yield* offersFor(domain.value, extension, buyer, office);
      const offer = Array.findFirst(offers, (one) => one.years === years);
      if (Option.isNone(offer)) return yield* new Refused({ rule: "domain_not_renewable", part });
      const term = termFrom(domain.value, offer.value);
      const lines = yield* domainLines(domain.value, extension, buyer, term);
      return { domain: domain.value, until: term.period.end, lines };
    }),
  );
});

/** Bills what was ordered in place of any renewal of these domains that is billed but not paid yet. */
export const take = (renewals: Effect.Success<ReturnType<typeof priced>>) =>
  Effect.forEach(
    renewals,
    ({ domain, until }) =>
      Effect.andThen(Domains.unbill(domain, "any"), Domains.update(domain.id, { nextInvoice: until })),
    { discard: true },
  );

/** Has domains and services billed as usual again whose ordered renewals were withdrawn. */
export const resume = (lines: ReadonlyArray<Invoices.Item>) =>
  Effect.forEach(
    lines,
    Effect.fnUntraced(function* (line) {
      const { domainId, kind, serviceId } = line;
      if (kind === "domain_renew" && Predicate.isNotNull(domainId)) {
        yield* Domains.rebill(yield* Domains.domainFrom(domainId), [line]);
      }
      if (kind === "service" && Predicate.isNotNull(serviceId)) {
        yield* Services.rebill(yield* Services.serviceFrom(serviceId), [line]);
      }
    }),
    { discard: true },
  );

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
  const { messages } = yield* accountWording;
  yield* Invoices.unbill(lines, messages.invoice.neverPaid);
});

/** The periods of a service that begin up to a day and are not billed yet. */
const openPeriods = Effect.fnUntraced(function* (service: Upgrades.Renewed, last: CalendarDate.CalendarDate) {
  const of = yield* repeated(service);
  if (Option.isNone(of)) return [];
  const { limits, next, start } = of.value;
  return Predicate.isNull(start) ? [] : periodsUntil(lastStart(limits, last), start, next);
});

/**
 * The next period of a service that its customer wants to pay for before it
 * is invoiced, with its price. The date up to which it is paid for moves when
 * the money is there.
 */
export const ahead = Effect.fnUntraced(function* (service: Upgrades.Renewed, buyer: Pricing.Buyer) {
  const { settings, today } = yield* Office;
  const { cycle, nextInvoice, status } = service;
  yield* Services.requireChangeable(service);
  const isOffered = settings.renewAhead && isBilledService(status) && Cycle.isRecurring(cycle);
  if (!isOffered || Predicate.isNull(nextInvoice)) return yield* Ledger.refuse("renewal_not_offered");
  const product = yield* productOf(service, buyer);
  const days = (product?.renewAhead ?? settings.renewAheadDays)[cycle];
  const [period] = yield* openPeriods(service, CalendarDate.max(nextInvoice, today));
  if (days === 0 || nextInvoice > CalendarDate.addDays(today, days) || period === undefined) {
    return yield* Ledger.refuse("renewal_not_offered");
  }
  return yield* pricedPeriods(service, buyer, [period], yield* Services.lastDayOf(service));
});

/** A service of the account as its renewals bill it. */
const renewedOf = Effect.fnUntraced(function* (id: ServiceId) {
  const [service] = yield* Upgrades.asRenewed([yield* Services.serviceOf(id)]);
  return yield* known(Effect.succeed(service));
});

/** The services that the customer can renew now. */
export const offers = Effect.fn("Renewals.offers")(function* ({ services: ids }: RenewalFilter) {
  const { read } = yield* Database;
  const { customer, currency } = yield* Account;
  const { settings } = yield* Office;
  if (!settings.renewAhead) return [];
  const buyer = yield* Pricing.buyerOf(customer);
  const services = yield* read.query.services.findMany({
    where: {
      customerId: customer.id,
      status: "active",
      ...(ids === undefined ? {} : { OR: [{ id: { in: [...ids] } }, { parentId: { in: [...ids] } }] }),
    },
    with: ofService.with,
    orderBy: { id: "asc" },
  });
  const found = yield* Effect.forEach(yield* Upgrades.asRenewed(services), (service) =>
    ahead(service, buyer).pipe(
      Effect.map(
        Array.map(({ line: { amount, period } }): RenewalOffer => ({
          service: serviceName(service),
          quantity: service.quantity,
          price: { amount, currency },
          period,
        })),
      ),
      Effect.catchTag("Refused", () => Effect.succeed([])),
    ),
  );
  return Array.flatten(found);
});

type WantedCart = Pick<Cart, "renewals" | "renewedServices"> & Pricing.WantedCart;

/** Prices what a cart renews, whose lines are summed up with those of what is new. */
const renewing = Effect.fnUntraced(function* (wanted: WantedCart, buyer: Pricing.Buyer) {
  const { id: customerId } = buyer;
  const services = yield* Effect.forEach(wanted.renewedServices, (id, index) =>
    (Predicate.isNull(customerId)
      ? Ledger.refuse("renewal_not_offered")
      : ofAccount(customerId)(Effect.flatMap(renewedOf(id), (service) => ahead(service, buyer)))
    ).pipe(
      // A cart can be older than whoever is signed in now, and says which part of it is not theirs.
      Effect.catchTag("NotFound", () => Ledger.refuse("renewal_not_offered")),
      Pricing.about(`renewedServices.${index}`),
    ),
  );
  const renewedServices = Array.flatten(services);
  const renewals = yield* priced(wanted.renewals, buyer);
  const lines = [...Array.map(renewedServices, Struct.get("line")), ...Array.flatMap(renewals, Struct.get("lines"))];
  return { renewals, renewedServices, lines };
});

/** Prices everything in a cart, what is new and what is renewed, as far as what is new can be ordered. */
export const quoted = Effect.fn("Renewals.quoted")(function* (wanted: WantedCart, buyer: Pricing.Buyer) {
  const { lines, ...renewed } = yield* renewing(wanted, buyer);
  return { ...(yield* Pricing.quoted(wanted, buyer, lines)), ...renewed };
});
export type QuotedCart = Effect.Success<ReturnType<typeof quoted>>;

/** The same for a cart that is ordered as a whole or not at all. */
export const cart = Effect.fn("Renewals.cart")(function* (wanted: WantedCart, buyer: Pricing.Buyer) {
  const { lines, ...renewed } = yield* renewing(wanted, buyer);
  return { ...(yield* Pricing.cart(wanted, buyer, lines)), ...renewed };
});
export type PricedCart = Effect.Success<ReturnType<typeof cart>>;

/**
 * Prepares what an order renews. A change of a service that waits for payment
 * was priced for another period, and a renewal of a domain that is billed
 * already is billed by the order instead.
 */
export const prepare = Effect.fn("Renewals.prepare")(function* ({
  renewals,
  renewedServices,
}: Pick<PricedCart, "renewals" | "renewedServices">) {
  yield* Effect.forEach(renewedServices, ({ service }) => Upgrades.withdraw(service.id), { discard: true });
  yield* keepPrices(renewedServices);
  yield* take(renewals);
});

/** Everything of some customers that goes on until somebody ends it. */
const keptBy = Effect.fnUntraced(function* (ids: ReadonlyArray<CustomerId>) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const customerId = { in: [...ids] };
  // What only waits for its panel to be deleted, or for that of the one that it is an add-on for, is not billed any more.
  const isEnding = { cancelRequests: { done: false, endsOn: { lte: today } } } as const;
  const isPaused = { billingPausedOn: { isNotNull: true } } as const;
  return {
    services: yield* Upgrades.asRenewed(
      yield* read.query.services.findMany({
        where: {
          customerId,
          status: { in: [...BilledServiceStatus.literals] },
          NOT: { OR: [isEnding, isPaused, { parent: { OR: [isEnding, isPaused] } }] },
        },
        with: { product: { columns: { ...ofProduct.columns, taxable: true } }, ...withPlanned },
        orderBy: { id: "asc" },
      }),
    ),
    domains: yield* read.query.domains.findMany({
      where: { customerId, status: { in: [...LiveDomainStatus.literals] } },
      with: { ...withBilled("any"), ...withPlanned },
      orderBy: { id: "asc" },
    }),
  };
});
const kept = Effect.flatMap(Account, ({ customer }) => keptBy([customer.id]));
type Kept = Effect.Success<typeof kept>;

const serviceLines = Effect.fnUntraced(function* (
  service: Upgrades.Renewed,
  buyer: Pricing.Buyer,
  periods: Array.NonEmptyReadonlyArray<Cycle.Period>,
) {
  // What waits for payment was priced for the period that ends now.
  yield* Upgrades.withdraw(service.id);
  yield* withdrawAhead(service);
  const endsOn = yield* Services.lastDayOf(service);
  const end = Array.lastNonEmpty(periods).end;
  yield* Services.update(service.id, {
    nextInvoice: Predicate.isNull(endsOn) ? end : CalendarDate.min(end, CalendarDate.max(endsOn, periods[0].start)),
  });
  const open = yield* Invoices.uninvoiced({ serviceId: service.id }, service.nextDue, periods);
  const renewals = yield* pricedPeriods(service, buyer, open, endsOn);
  yield* keepPrices(renewals);
  return Array.map(renewals, Struct.get("line"));
});

/** The renewals of a domain for periods that are not invoiced yet. */
const domainRenewals = Effect.fnUntraced(function* (
  domain: Billed,
  extension: Pricing.OfferedExtension,
  buyer: Pricing.Buyer,
  periods: Array.NonEmptyReadonlyArray<Cycle.Period>,
) {
  const { settings } = yield* Office;
  const { id, nextDue, recurringAmount, years } = domain;
  const planned = (yield* plannedFor({ domainId: id })) ?? null;
  const last = Array.lastNonEmpty(periods);
  const priceOf = ({ start }: Cycle.Period) => agreedFor(recurringAmount, planned, start);
  yield* Domains.update(id, { nextInvoice: last.end, recurringAmount: priceOf(last) });
  const open = yield* Invoices.uninvoiced({ domainId: id }, nextDue, periods);
  const lines = yield* Effect.forEach(open, (period) =>
    domainLines(domain, extension, buyer, {
      amount: due(priceOf(period), buyer.terms, { taxable: settings.taxDomains }),
      period,
      years,
    }),
  );
  return Array.flatten(lines);
});

/** Lines for what is renewed, with the service or domain that they are about and how its customer likes to pay. */
interface Renewed {
  readonly about: DomainId | ServiceId;
  readonly gateway: GatewayName | null;
  readonly lines: ReadonlyArray<Invoices.Line>;
}

/** What goes on one invoice: what is renewed, and what else there is. */
interface Bill {
  readonly parts: ReadonlyArray<Renewed>;
  readonly beside: ReadonlyArray<Billables.Beside>;
}

/** The service that an invoice is about: for an add-on the one that it is for. */
const mainOf = ({ id, parentId }: Services.Service) => parentId ?? id;

/** Where everything on an invoice is paid in the same way, so is the invoice. Otherwise customers choose. */
const gatewayOf = (parts: ReadonlyArray<Renewed>) => {
  const [gateway, ...others] = Array.dedupe(
    Array.map(
      Array.filter(parts, ({ lines }) => lines.length > 0),
      Struct.get("gateway"),
    ),
  );
  return others.length === 0 ? (gateway ?? undefined) : undefined;
};

/** Whether one of the IDs in a line is meant, whatever it is of. No two records have the same one. */
const namesOne = (line: Invoices.Line, isMeant: (id: string) => boolean) =>
  Array.some(Record.values<string, unknown>({ ...line }), (value) => Predicate.isString(value) && isMeant(value));

/**
 * Invoices the periods that are chosen of everything and what else there is
 * to invoice: together, or each service with its add-ons and each domain by
 * itself, and what has just come from another account apart from the rest. The
 * customer is mailed the invoices if they are `announced`.
 */
const renew = Effect.fnUntraced(function* <E, R>(
  { domains, services }: Kept,
  choose: (repeated: Repeated) => Effect.Effect<ReadonlyArray<Cycle.Period>, E, R>,
  others: ReadonlyArray<Billables.Beside>,
  announced: boolean,
) {
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  const buyer = yield* Pricing.buyerOf(customer);
  const { separateInvoices } = yield* termsOf(customer);
  const extensionOf = yield* extensionsOf(domains, buyer);

  const renewal = Effect.fnUntraced(function* <F, S>(
    about: DomainId | ServiceId,
    gateway: GatewayName | null,
    of: Option.Option<Repeated>,
    bill: (periods: Array.NonEmptyReadonlyArray<Cycle.Period>) => Effect.Effect<ReadonlyArray<Invoices.Line>, F, S>,
  ) {
    const periods = Option.isNone(of) ? [] : yield* choose(of.value);
    return { about, gateway, lines: Array.isReadonlyArrayNonEmpty(periods) ? yield* bill(periods) : [] };
  });
  const renewed: ReadonlyArray<Renewed> = [
    // Add-ons come after the service that they are for.
    ...(yield* Effect.forEach(Array.sort(services, Order.mapInput(Order.String, mainOf)), (service) =>
      Effect.flatMap(repeated(service), (of) =>
        renewal(mainOf(service), service.gateway, of, (periods) => serviceLines(service, buyer, periods)),
      ),
    )),
    ...(yield* Effect.forEach(domains, (domain) =>
      renewal(domain.id, domain.gateway, Option.some(repeatedDomain(domain)), (periods) =>
        Effect.flatMap(extensionOf(domain), (extension) => domainRenewals(domain, extension, buyer, periods)),
      ),
    )),
  ];

  const isMoved = yield* Mergers.movedInto(customer.id);
  const bills = yield* Effect.forEach(
    [false, true],
    Effect.fnUntraced(function* (side) {
      const own = Array.filter(renewed, ({ about, lines }) => lines.length > 0 && isMoved(about) === side);
      const beside = Array.filter(others, ({ line }) => namesOne(line, isMoved) === side);
      const parted: ReadonlyArray<Bill> = separateInvoices
        ? [
            ...Array.map(Record.values(Array.groupBy(own, Struct.get("about"))), (parts) => ({ parts, beside: [] })),
            { parts: [], beside },
          ]
        : [{ parts: own, beside }];
      const found = Array.filter(parted, (one) => one.parts.length + one.beside.length > 0);
      if (!Array.isReadonlyArrayNonEmpty(found)) return [];
      const [next, ...more] = found;
      const waiting = yield* Billables.forNextInvoice((id) => isMoved(id) === side);
      return [{ ...next, beside: Array.appendAll(next.beside, waiting) }, ...more];
    }),
  );
  return yield* Effect.forEach(Array.flatten(bills), ({ beside, parts }) => {
    const lines = Array.flatMap(parts, Struct.get("lines"));
    // What is not paid for in advance has no day of its own.
    const days = [
      ...Array.map(beside, ({ terms }) => CalendarDate.addDays(today, terms.daysToPay)),
      ...Array.map(lines, ({ kind, period }) =>
        Predicate.isUndefined(period)
          ? CalendarDate.addDays(today, usualDays)
          : // A domain is lost if its renewal is late, so it can be due some days earlier.
            CalendarDate.addDays(
              period.start,
              Array.contains(["domain_renew", "domain_extra"], kind) ? -settings.domainsDueBefore : 0,
            ),
      ),
    ];
    return Invoices.raise({
      lines: [...lines, ...Array.map(beside, Struct.get("line"))],
      due: Array.reduce(days, days[0] ?? today, CalendarDate.min),
      owed: true,
      gateway: gatewayOf(parts),
      announce: announced && (lines.length > 0 || Array.some(beside, ({ terms }) => terms.notify)),
    });
  });
});

/** What of it is renewed without a word. */
const goingOn = Effect.map(kept, ({ domains, services }): Kept => ({
  services,
  // Who wants a domain back from redemption has to say so, as that costs much more.
  domains: Array.filter(domains, ({ autoRenew, status }) => autoRenew && (status === "active" || status === "grace")),
}));

/** Invoices everything of the customer that is to be renewed soon, and what else is planned for today. */
const invoiceToday = Effect.fnUntraced(function* (announced: boolean) {
  const { customer } = yield* Account;
  if (customer.status === "closed") return [];
  return yield* renew(
    yield* goingOn,
    periodsToday,
    [
      ...Array.map(yield* Metering.dueToday, (line) => ({ line, terms: Billables.usualTerms })),
      ...(yield* Billables.dueToday),
    ],
    announced,
  );
});

/** Invoices what is due today, and mails the invoices. */
export const invoice = invoiceToday(true).pipe(Effect.withSpan("Renewals.invoice"));

/** Invoices what is to be renewed soon of the services and domains that the customer has just taken over. */
export const invoiceTaken = Effect.fn("Renewals.invoiceTaken")(function* (
  taken: Pick<RenewalChoice, "domains" | "services">,
  announced: boolean,
) {
  const { domains, services } = yield* goingOn;
  yield* renew(
    {
      services: Array.filter(services, (service) => Array.contains(taken.services, mainOf(service))),
      domains: Array.filter(domains, ({ id }) => Array.contains(taken.domains, id)),
    },
    periodsToday,
    [],
    announced,
  );
});

/** Staff who ask for an invoice are told if there is none. */
const atLeastOne = (invoices: ReadonlyArray<Ledger.Invoice>) =>
  Array.isReadonlyArrayNonEmpty(invoices) ? Effect.void : Ledger.refuse("nothing_to_invoice");

/** What the daily work would invoice today, at once. Staff choose whether the customer is mailed the invoices. */
export const invoiceDue = Effect.fn("Renewals.invoiceDue")(function* ({ notify }: DueInvoicing) {
  yield* atLeastOne(yield* invoiceToday(notify));
});

/** Invoices the next period of what is chosen, however far away it is, and other things once, whatever is planned. */
export const invoiceAhead = Effect.fn("Renewals.invoiceAhead")(function* (chosen: RenewalChoice) {
  const { domains, services } = yield* kept;
  const invoices = yield* renew(
    {
      services: yield* Effect.forEach(chosen.services, (id) => among(services, id)),
      domains: yield* Effect.forEach(chosen.domains, (id) => among(domains, id)),
    },
    nextPeriod,
    Array.flatten(yield* Effect.forEach(chosen.billables, Billables.now)),
    true,
  );
  yield* atLeastOne(invoices);
});

/**
 * Invoices billable items of any customers at once, with one invoice for each
 * customer. Answers what was refused, which is all of a customer or none.
 */
export const invoiceBillables = Effect.fn("Renewals.invoiceBillables")(function* (ids: ReadonlyArray<BillableId>) {
  const found = yield* inquiry(
    Database.use(({ read }) =>
      read.query.billables.findMany({
        where: { id: { in: [...ids] } },
        columns: { id: true, customerId: true, plan: true },
      }),
    ),
  );
  const [open, over] = Array.partition(found, (billable) =>
    billable.plan === null ? Result.fail(billable.id) : Result.succeed(billable),
  );
  const refused = yield* Effect.forEach(
    Record.toEntries(Array.groupBy(open, Struct.get("customerId"))),
    Effect.fnUntraced(function* ([customerId, theirs]) {
      const billables = Array.map(theirs, Struct.get("id"));
      const [why] = yield* Several.each([CustomerId.make(customerId)], (id) =>
        operation(withAccount(id)(invoiceAhead({ services: [], domains: [], billables }))),
      );
      return why === undefined ? [] : Array.map(billables, (id) => ({ ...why, id }));
    }),
    { concurrency: 4 },
  );
  return [...Array.map(over, (id) => ({ id, rule: "nothing_to_invoice" as const })), ...Array.flatten(refused)];
});

/**
 * Makes billable items of what staff bill while they work on something else,
 * and invoices them at once if they want it so. Otherwise they wait for the
 * next invoice, or for staff to decide.
 */
export const charge = Effect.fn("Renewals.charge")(function* (
  items: ReadonlyArray<Omit<BillableInput, "note" | "plan">>,
  invoicing: Invoicing,
) {
  const plan: PlanInput = invoicing === "next" ? { _tag: "NextInvoice" } : { _tag: "Held" };
  const billables = yield* Effect.forEach(items, (item) => Billables.add({ ...item, plan, note: "" }));
  if (invoicing === "now") yield* invoiceAhead({ services: [], domains: [], billables });
  return billables;
});

/** The days from the one up to which a service is paid until another, as a line of an invoice. */
const daysUntil = Effect.fnUntraced(function* (id: ServiceId, day: CalendarDate.CalendarDate, buyer: Pricing.Buyer) {
  const { wording } = buyer;
  const service = yield* Services.serviceOf(id);
  yield* Services.requireChangeable(service);
  const { nextDue } = service;
  const renewed = yield* renewedOf(id);
  // The days follow those that are paid for, perhaps already with the plan that it is to get.
  const { anchorDay, custom, cycle, domain, productId, quantity, recurringAmount } =
    Predicate.isNotNull(renewed.changesOn) && Predicate.isNotNull(nextDue) && renewed.changesOn < nextDue
      ? renewed
      : service;
  const item = { custom, product: (yield* productOf({ productId }, buyer)) ?? null };
  const { taxable } = itemTaxable(item);
  const days = Option.flatMap(Option.fromNullishOr(nextDue), (paidUntil) =>
    Proration.until(due(recurringAmount, buyer.terms, { taxable }), cycle, paidUntil, anchorDay, day),
  );
  if (Option.isNone(days)) return yield* Ledger.refuse("due_day_out_of_reach");
  const { amount, period, shares } = days.value;
  const name = named(wording, wording.translate(itemName(item)), { domain, quantity });
  return {
    service,
    period,
    shares,
    line: {
      kind: "service",
      moves: true,
      serviceId: id,
      description: during(wording, name, period),
      amount,
      taxable,
      period,
      parts: Proration.explained(Proration.named(name, shares)),
    } satisfies Invoices.Line,
  };
});

const daysOfAll = Effect.fnUntraced(function* (id: ServiceId, { day, others }: Pick<DueDayMove, "day" | "others">) {
  const { customer } = yield* Account;
  const buyer = yield* Pricing.buyerOf(customer);
  const services = Array.dedupe([id, ...others]);
  return { buyer, moved: yield* Effect.forEach(services, (service) => daysUntil(service, day, buyer)) };
});

/** What it costs to have a service due on another day, and others with it. */
export const quoteDueDays = Effect.fn("Renewals.quoteDueDays")(function* (
  id: ServiceId,
  move: Pick<DueDayMove, "day" | "others">,
) {
  const { currency } = yield* Account;
  const { buyer, moved } = yield* daysOfAll(id, move);
  const { taxes, wording } = buyer;
  const lines = Array.map(moved, Struct.get("line"));
  const { subtotal, total } = Tax.compute(taxes, lines);
  const money = (amount: Amount.Amount): Money => ({ amount, currency: Struct.pick(currency, ["code", "decimals"]) });
  return {
    services: Array.flatMap(moved, ({ period, service, shares }) =>
      Array.map(shares, ({ amount, price, ...days }) => ({
        id: service.id,
        nextDue: period.start,
        share: { ...days, amount: money(amount), price: money(price) },
      })),
    ),
    subtotal: money(subtotal),
    taxes: Tax.charges(taxes, lines, wording.translate),
    taxInclusive: taxes.inclusive,
    due: money(total),
  } satisfies DueDayQuote;
});

/**
 * Has a service due on another day, and others with it. If the days until then are to be paid it holds from when they are,
 * and all of them are on one invoice. Otherwise it holds at once.
 */
export const moveDueDays = Effect.fn("Renewals.moveDueDays")(function* (id: ServiceId, move: DueDayMove) {
  const { day, isBilled } = move;
  const { moved } = yield* daysOfAll(id, move);
  yield* Effect.forEach(
    moved,
    Effect.fnUntraced(function* ({ service }) {
      yield* Upgrades.withdraw(service.id);
      if (!isBilled) return yield* Services.revise(service, Services.dueOn(day));
      yield* Services.update(service.id, { nextInvoice: day });
      if (Predicate.isNotNull(service.nextInvoice)) yield* PlannedChanges.bring(service.id, service.nextInvoice, day);
      return yield* auditAccount({ _tag: "DueDayMoved", ...(yield* Services.reference(service)), due: day });
    }),
    { discard: true },
  );
  const lines = Array.map(moved, Struct.get("line"));
  if (!isBilled || !Array.isReadonlyArrayNonEmpty(lines)) return null;
  return yield* Invoices.raise({
    lines,
    due: Array.min(
      Array.map(lines, ({ period }) => period.start),
      Order.String,
    ),
    owed: true,
    announce: true,
  });
});

/** The services of the account whose due day can be moved together with that of one, which comes first. */
export const movable = Effect.fn("Renewals.movable")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const first = yield* Services.serviceOf(id);
  yield* Services.requireChangeable(first);
  if (Predicate.isNull(first.nextDue)) return yield* Ledger.refuse("due_day_out_of_reach");
  const { currency, customer } = yield* Account;
  const { terms } = yield* Pricing.buyerOf(customer);
  const services = yield* read.query.services.findMany({
    where: { customerId: customer.id, status: "active", nextDue: { isNotNull: true } },
    with: { product: { columns: { ...ofProduct.columns, taxable: true } } },
    orderBy: { nextDue: "asc", id: "asc" },
  });
  const found = yield* Effect.forEach(services, (service) =>
    Services.requireChangeable(service).pipe(
      Effect.as([service]),
      Effect.catchTag("Refused", () => Effect.succeed([])),
    ),
  );
  const [[own], others] = Array.partition(Array.flatten(found), (service) =>
    service.id === id ? Result.succeed(service) : Result.fail(service),
  );
  return Array.flatMap(own === undefined ? others : [own, ...others], (service): ReadonlyArray<Movable> => {
    const { anchorDay, cycle, nextDue, recurringAmount } = service;
    if (!Cycle.isRecurring(cycle) || Predicate.isNull(nextDue)) return [];
    return Option.match(Cycle.next(cycle, nextDue, anchorDay), {
      onNone: () => [],
      onSome: (latest) => [
        {
          ...serviceName(service),
          cycle,
          recurring: {
            amount: due(recurringAmount, terms, itemTaxable(service)),
            currency: Struct.pick(currency, ["code", "decimals"]),
          },
          nextDue,
          latest,
        },
      ],
    });
  });
});

/** What the customer keeps, when it is renewed next, and what that costs. */
export const upcoming = Effect.gen(function* () {
  const { read } = yield* Database;
  const { currency, customer } = yield* Account;
  const { settings } = yield* Office;
  const { terms } = yield* Pricing.buyerOf(customer);
  const money = (amount: Amount.Amount): Money => ({ amount, currency: Struct.pick(currency, ["code", "decimals"]) });
  const { domains, services } = yield* kept;
  const owed = yield* read.query.invoiceItems.findMany({
    where: { ...Invoices.unpaid, invoice: { ...Invoices.unpaid.invoice, customerId: customer.id } },
    columns: { serviceId: true, domainId: true },
  });
  const billables = yield* read.query.billables.findMany({
    where: { customerId: customer.id, plan: { isNotNull: true } },
    orderBy: { id: "asc" },
  });
  const isOwed = (id: DomainId | ServiceId) =>
    Array.some(owed, ({ domainId, serviceId }) => domainId === id || serviceId === id);
  const next = (
    id: DomainId | ServiceId,
    begins: CalendarDate.CalendarDate,
    { planned, recurringAmount }: { readonly planned: Planned | null; readonly recurringAmount: Agreed },
    what: Taxable,
  ) => ({ begins, price: money(due(agreedFor(recurringAmount, planned, begins), terms, what)), isOwed: isOwed(id) });
  return {
    services: Array.flatMap(services, (service) => {
      const { cycle, id, nextInvoice } = service;
      return Predicate.isNull(nextInvoice) || !Cycle.isRecurring(cycle)
        ? []
        : [{ ...serviceName(service), cycle, ...next(id, nextInvoice, service, itemTaxable(service)) }];
    }),
    domains: Array.map(domains, (domain) => ({
      ...Struct.pick(domain, ["id", "name", "years"]),
      ...next(domain.id, domain.nextInvoice, domain, { taxable: settings.taxDomains }),
    })),
    billables: Array.map(billables, ({ description, id, worth }) => ({ id, description, cost: money(costOf(worth)) })),
  } satisfies UpcomingRenewals;
}).pipe(Effect.withSpan("Renewals.upcoming"));

/** The day on which each of some customers gets the next invoice for what they keep. Who has nothing to renew is left out. */
export const nextInvoices = Effect.fn("Renewals.nextInvoices")(function* (ids: ReadonlyArray<CustomerId>) {
  const { domains, services } = yield* keptBy(ids);
  const dayFor = yield* invoiceDays(ids);
  const found = yield* Effect.forEach(
    ids,
    Effect.fnUntraced(function* (id) {
      const dayOf = dayFor(id);
      const coming = Array.sort(
        Array.flatMap(services, (service) => {
          const { customerId, cycle, nextInvoice } = service;
          return customerId !== id || Predicate.isNull(nextInvoice) || !Cycle.isRecurring(cycle)
            ? []
            : [{ service, on: dayOf(renewedAs(cycle), nextInvoice) }];
        }),
        Order.mapInput(Order.String, ({ on }: { readonly on: CalendarDate.CalendarDate }) => on),
      );
      // Until when a service is billed is asked only of those that come first.
      const first = yield* ofAccount(id)(
        Effect.findFirst(coming, ({ service }) =>
          Effect.map(
            repeated(service),
            Option.exists(({ limits, start }) => Predicate.isNotNull(start) && lastStart(limits, start) === start),
          ),
        ),
      );
      const days = [
        ...Array.fromOption(Option.map(first, ({ on }) => on)),
        ...pipe(
          domains,
          // Who wants a domain back from redemption has to say so.
          Array.filter(
            ({ autoRenew, customerId, status }) => customerId === id && autoRenew && status !== "redemption",
          ),
          Array.map(({ nextInvoice }) => dayOf("domains", nextInvoice)),
        ),
      ];
      return Array.isReadonlyArrayNonEmpty(days) ? [[id, Array.min(days, Order.String)] as const] : [];
    }),
  );
  return HashMap.fromIterable(Array.flatten(found));
});

/** What a line for a domain or one of its extras says, for another invoice. */
const again = (item: Invoices.Item): Option.Option<Invoices.Line> => {
  const { domainExtraId, domainId, kind } = item;
  const content = Invoices.contentOf(item);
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
  const open = yield* Domains.unpaidRenewals(domain, "any");
  const lines = Array.getSomes(Array.map(open, again));
  if (Array.isReadonlyArrayEmpty(lines)) return;
  yield* Invoices.unbill(open, buyer.wording.messages.invoice.paidLate);
  yield* Invoices.raise({
    lines: [...lines, yield* lateLine(domain, term, buyer)],
    due: today,
    // Nobody shall be charged for a redemption without wanting it.
    owed: term.stage === "grace" && domain.autoRenew,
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
  const late = yield* Domains.lateTerms(domain, yield* Pricing.findExtension(buyer, domain.extension));
  const stage = stageAfter(late, CalendarDate.daysUntil(expiresOn, today));
  if (Option.isNone(stage)) yield* Domains.ended(domain, "expired");
  else if (stage.value.stage !== status) yield* enter(domain, stage.value, buyer);
});
