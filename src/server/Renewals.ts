/** Raises the invoices for what a customer keeps: services, their add-ons and domains. Domains can also be renewed in an order. */
import { Array, Effect, Option, Predicate, Record, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Cart } from "#domain/Cart";
import * as Cycle from "#domain/Cycle";
import { agree, charged, due } from "#domain/Discount";
import type { Renewable, RenewableFilter } from "#domain/Domains";
import { Refused } from "#domain/Errors";
import { type LateTerm, stageAfter, usualPeriods } from "#domain/Extensions";
import type { DomainId, ServiceId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import { toAscii } from "#domain/Text";
import { isLiveDomain, LiveDomainStatus, LiveServiceStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import { given, matching } from "./database/Search.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { Account, accountMoney, accountWording, asked, known, Office } from "./Operation.ts";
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
      amount: due(agreed, buyer.terms, product),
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
const withBilled = (which: "any" | "paid") => ({
  extras: {
    ...Domains.withExtras.extras,
    with: {
      lines: {
        columns: { periodStart: true, periodEnd: true } as const,
        where: {
          OR: [{ invoice: Invoices.settled }, ...(which === "any" ? [{ invoice: { status: "unpaid" as const } }] : [])],
        },
      },
    },
  },
});

interface Billed extends Domains.Domain {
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
const feeNow = (domain: Domains.Domain, extension: Pricing.OfferedExtension): Option.Option<LateTerm> =>
  Domains.awaitsRenewal(domain)
    ? Option.none()
    : Array.findFirst(Domains.lateTerms(domain, extension), ({ fee, stage }) => stage === domain.status && fee > 0);

/** What a renewal of a domain costs: its years, its extras during them, and a fee if it has expired. */
const domainLines = Effect.fnUntraced(function* (
  domain: Billed,
  extension: Pricing.OfferedExtension,
  buyer: Pricing.Buyer,
  { amount, period, years }: Term,
) {
  const { settings } = yield* Office;
  const { terms, wording } = buyer;
  const taxed = { taxable: settings.taxDomains };
  const { extras, id, name } = domain;
  const late = feeNow(domain, extension);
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
const extensionsOf = Effect.fnUntraced(function* (domains: ReadonlyArray<Domains.Domain>, buyer: Pricing.Buyer) {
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
const offersFor = (
  domain: Domains.Domain,
  extension: Pricing.OfferedExtension,
  { terms }: Pricing.Buyer,
  { settings, today }: Pick<Office["Service"], "settings" | "today">,
) => {
  const { expiresOn, nextDue, recurringAmount, status, years: usual } = domain;
  const taxed = { taxable: settings.taxDomains };
  const isInTime =
    status === "active" || Array.some(Domains.lateTerms(domain, extension), ({ stage }) => stage === status);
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
};

const termFrom = ({ nextDue: start }: Domains.Domain, { amount, years }: Pick<Term, "amount" | "years">): Term => ({
  amount,
  years,
  period: { start, end: CalendarDate.addYears(start, years) },
});

/** The domains that the customer can renew, now or later, those that expire first before the others. */
export const renewable = Effect.fn("Renewals.renewable")(function* ({ search }: RenewableFilter) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const office = yield* Office;
  const buyer = yield* Pricing.buyerOf(customer);
  const found = yield* read.query.domains.findMany({
    where: {
      customerId: customer.id,
      status: { in: [...LiveDomainStatus.literals] },
      RAW: ({ name }) => given(matching(search === undefined ? undefined : toAscii(search), [name])),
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
      const { from, offers } = offersFor(domain, extension, buyer, office);
      const fee = Option.map(feeNow(domain, extension), (term) =>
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

/** For each of some domains of the account the shortest renewal that can be ordered today, if there is one. */
export const shortest = Effect.fn("Renewals.shortest")(function* (ids: ReadonlyArray<DomainId>) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const office = yield* Office;
  const buyer = yield* Pricing.buyerOf(customer);
  const found = yield* read.query.domains.findMany({
    where: { id: { in: [...ids] }, customerId: customer.id },
    with: withBilled("paid"),
  });
  const extensionOf = yield* extensionsOf(found, buyer);
  return yield* Effect.forEach(
    ids,
    Effect.fnUntraced(function* (id) {
      const domain = yield* asked(
        Effect.succeed(Array.findFirst(found, (one) => one.id === id).pipe(Option.getOrUndefined)),
      );
      const { offers } = isLiveDomain(domain.status)
        ? offersFor(domain, yield* extensionOf(domain), buyer, office)
        : { offers: [] };
      return { id, name: domain.name, years: Option.getOrNull(Option.map(Array.head(offers), Struct.get("years"))) };
    }),
  );
});

/** What the renewals in a cart cost. Nobody renews the domains of others. */
export const priced = Effect.fn("Renewals.priced")(function* (renewals: Cart["renewals"], buyer: Pricing.Buyer) {
  if (Array.isReadonlyArrayEmpty(renewals)) return [];
  const { read } = yield* Database;
  const office = yield* Office;
  const domains = Predicate.isNull(buyer.id)
    ? []
    : yield* read.query.domains.findMany({
        where: { id: { in: Array.map(renewals, Struct.get("domainId")) }, customerId: buyer.id },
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
      const { offers } = offersFor(domain.value, extension, buyer, office);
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

/** Has domains billed as usual again whose ordered renewals were withdrawn. */
export const resume = (lines: ReadonlyArray<Invoices.Item>) =>
  Effect.forEach(
    lines,
    Effect.fnUntraced(function* (line) {
      const { domainId, kind } = line;
      if (kind !== "domain_renew" || Predicate.isNull(domainId)) return;
      yield* Domains.rebill(yield* Domains.domainFrom(domainId), [line]);
    }),
    { discard: true },
  );

/** Lines for what is to be renewed, with the service or domain that they are about. */
interface Renewed {
  readonly about: DomainId | ServiceId;
  readonly lines: ReadonlyArray<Invoices.Line>;
}

const raise = Effect.fnUntraced(function* (lines: ReadonlyArray<Invoices.Line>) {
  const { settings, today } = yield* Office;
  // A domain can be due some days earlier, as it is lost if its renewal is late.
  const daysBefore = (kind: Invoices.Line["kind"]) =>
    kind === "domain_renew" || kind === "domain_extra" ? settings.domainsDueBefore : 0;
  const days = Array.map(lines, ({ kind, period }) =>
    CalendarDate.addDays(period?.start ?? today, 0 - daysBefore(kind)),
  );
  if (!Array.isReadonlyArrayNonEmpty(days)) return;
  yield* Invoices.raise({
    lines,
    due: Array.reduce(days, days[0], CalendarDate.min),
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
        amount: due(recurringAmount, buyer.terms, { taxable }),
        taxable,
        period,
      }));
      return { about: serviceId, lines };
    }),
  );

  const taxed = { taxable: settings.taxDomains };
  const domains = yield* read.query.domains.findMany({
    where: {
      customerId: customer.id,
      autoRenew: true,
      nextInvoice: { lte: CalendarDate.addDays(last, settings.domainsDueBefore) },
      // Who wants a domain back from redemption has to say so, as that costs much more.
      status: { in: ["active", "grace"] },
    },
    with: withBilled("any"),
    orderBy: { id: "asc" },
  });
  const extensionOf = yield* extensionsOf(domains, buyer);
  const kept = yield* Effect.forEach(
    domains,
    Effect.fnUntraced(function* (domain) {
      const { id, nextDue, nextInvoice: start, recurringAmount, years } = domain;
      const end = CalendarDate.addYears(start, years);
      yield* Domains.update(id, { nextInvoice: end });
      const open = yield* Invoices.uninvoiced({ domainId: id }, nextDue, [{ start, end }]);
      const lines = yield* Effect.forEach(open, (period) =>
        Effect.flatMap(extensionOf(domain), (extension) =>
          domainLines(domain, extension, buyer, { amount: due(recurringAmount, buyer.terms, taxed), period, years }),
        ),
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
  const open = yield* Domains.unpaidRenewals(domain, "any");
  const lines = Array.getSomes(Array.map(open, again));
  if (Array.isReadonlyArrayEmpty(lines)) return;
  yield* Invoices.unbill(open);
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
  const late = Domains.lateTerms(domain, yield* Pricing.findExtension(buyer, domain.extension));
  const stage = stageAfter(late, CalendarDate.daysUntil(expiresOn, today));
  if (Option.isNone(stage)) yield* Domains.ended(domain, "expired");
  else if (stage.value.stage !== status) yield* enter(domain, stage.value, buyer);
});
