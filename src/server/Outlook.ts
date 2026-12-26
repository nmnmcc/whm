/** What an account pays for again and again: when it is due next, by what it is paid, and what a year of it costs. */
import { Array, Effect, Function, Number, Option, Order, pipe, Predicate, Record, Result, Struct } from "effect";

import { type CustomerSession, mayAccess } from "#domain/Access";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { due } from "#domain/Discount";
import type { DomainId, ServiceId } from "#domain/Ids";
import { type Installment, type Outlook, type OutlookEntry, type OutlookFilter, Renewing } from "#domain/Renewals";
import type { Cell } from "#domain/Reports";
import * as Tax from "#domain/Tax";
import { BilledServiceStatus, type ContactPermission, LiveDomainStatus } from "#domain/Vocabulary";

import * as Billables from "./Billables.ts";
import * as Corrections from "./Corrections.ts";
import { Database } from "./database/Database.ts";
import { given } from "./database/Search.ts";
import { Account, accountMoney, Office } from "./Operation.ts";
import * as OwnFiles from "./OwnFiles.ts";
import * as Payments from "./Payments.ts";
import { agreedFor, withPlanned } from "./PlannedPrices.ts";
import * as Pricing from "./Pricing.ts";
import * as Reach from "./Reach.ts";
import { ofProduct, serviceName } from "./Reference.ts";
import * as Renewals from "./Renewals.ts";
import * as Services from "./Services.ts";
import * as Upgrades from "./Upgrades.ts";

/** What waits for its payment for something that is renewed. */
interface Owed {
  readonly amount: Amount.Amount;
  readonly invoice: NonNullable<OutlookEntry["invoice"]> & {
    readonly dueOn: CalendarDate.CalendarDate;
    readonly gateway: Parameters<Effect.Success<typeof Payments.charged>>[0];
  };
}

/** What is due for the services and domains of the account with its taxes, as far as it is invoiced already. */
const owed = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.invoices.findMany({
    where: { customerId: customer.id, status: "unpaid" },
    with: {
      items: {
        where: { standing: "billed" },
        with: { domainExtra: { columns: { domainId: true } } },
        orderBy: { id: "asc" },
      },
    },
    orderBy: { id: "asc" },
  });
  return Array.flatMap(found, (invoice) => {
    const policy = Corrections.policyOf(invoice);
    const lines = Array.map(invoice.items, (item) => ({
      ...item,
      amount: Amount.subtract(item.amount, item.credited),
    }));
    return Array.map(
      Array.zip(lines, Tax.byLine(policy, lines)),
      ([{ amount, domainExtra, domainId, serviceId }, tax]) => ({
        about: serviceId ?? domainId ?? domainExtra?.domainId,
        amount: policy.inclusive ? amount : Amount.sum(amount, tax),
        invoice,
      }),
    );
  });
});
type Line = Effect.Success<typeof owed>[number];

/** Puts together what stands on the same invoice. */
const byInvoice = (lines: ReadonlyArray<Line>): ReadonlyArray<Owed> =>
  Array.map(Record.values(Array.groupBy(lines, ({ invoice }) => invoice.id)), (same) => ({
    invoice: same[0].invoice,
    amount: Amount.sumAll(Array.map(same, Struct.get("amount"))),
  }));

/** What is known of something before it stands in the list. */
interface Known {
  readonly what: OutlookEntry["what"];
  readonly day: CalendarDate.CalendarDate;
  readonly isAutomatic: boolean;
  readonly isChangeable: boolean;
  readonly isAhead: boolean;
  readonly gateway: Owed["invoice"]["gateway"];
  readonly owed: ReadonlyArray<Owed>;
  /** What will be invoiced for it, when that happens, and when it is due. */
  readonly coming: ReadonlyArray<{
    readonly invoicedOn: CalendarDate.CalendarDate;
    readonly day: CalendarDate.CalendarDate;
    readonly amount: Amount.Amount;
  }>;
  /** What the period costs that would come next, with its taxes. */
  readonly next: Tax.Totals;
}

const byDay = Order.mapInput(Order.String, ({ day }: { readonly day: CalendarDate.CalendarDate }) => day);

type Due = Pick<Known["coming"][number], "amount" | "day">;

/** Puts together what is due on the same day. */
const dueOnDays = (all: ReadonlyArray<Due>): ReadonlyArray<Due> =>
  Array.map(Record.values(Array.groupBy(Array.sort(all, byDay), Struct.get("day"))), (same) => ({
    day: same[0].day,
    amount: Amount.sumAll(Array.map(same, Struct.get("amount"))),
  }));

/** The invoice that waits for something, and what is charged for it. Only whoever sees the invoices is told of them. */
const billingFor = Effect.fnUntraced(function* (session: CustomerSession) {
  type Billing = Pick<OutlookEntry, "invoice" | "method">;
  if (!mayAccess(session, "billing")) return (): Billing => ({ method: null, invoice: null });
  const chargedFor = yield* Payments.charged;
  return ({ gateway, isAutomatic, owed: [waiting], what }: Known, amount: Amount.Amount): Billing => ({
    method: (isAutomatic ? chargedFor(waiting?.invoice.gateway ?? gateway, amount, what.id) : [])[0] ?? null,
    invoice: waiting === undefined ? null : Struct.pick(waiting.invoice, ["id", "number", "status"]),
  });
});

const entryOf = Effect.fnUntraced(function* (known: Known, billing: Effect.Success<ReturnType<typeof billingFor>>) {
  const { coming, day, isAhead, isAutomatic, isChangeable, next, owed: open, what } = known;
  const [waiting] = open;
  const amount = waiting?.amount ?? next.total;
  const payments = dueOnDays([
    ...Array.map(open, ({ amount: rest, invoice }) => ({ day: invoice.dueOn, amount: rest })),
    ...coming,
  ]);
  return {
    what,
    day,
    price: yield* accountMoney(amount),
    isAutomatic,
    isChangeable,
    ...billing(known, amount),
    isAhead,
    payments: yield* Effect.forEach(payments, ({ amount: each, day: on }) =>
      Effect.map(accountMoney(each), (price): Installment => ({ day: on, price })),
    ),
  } satisfies OutlookEntry;
});

/** The last day that the outlook reaches: the end of the eleventh month from now. */
const reached = Effect.map(Office, ({ today }) => CalendarDate.addDays(CalendarDate.addMonths(today, 12, 1), -1));

/** What is billed again: one service with its add-ons, or all of them. */
const findServices = Effect.fnUntraced(function* (id?: ServiceId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const isReached = yield* Reach.ofServices;
  const request = { where: { done: false }, columns: { cause: true, endsOn: true } } as const;
  const isLeaving = { cancelRequests: { done: false, endsOn: { lte: today } } } as const;
  return yield* read.query.services.findMany({
    where: {
      customerId: customer.id,
      RAW: (service) => given(isReached(service)),
      status: { in: [...BilledServiceStatus.literals] },
      ...(id === undefined ? {} : { OR: [{ id }, { parentId: id }] }),
      // What ends today is not due any more.
      NOT: { OR: [isLeaving, { parent: isLeaving }] },
    },
    with: {
      product: { columns: { ...ofProduct.columns, taxable: true } },
      cancelRequests: request,
      parent: { columns: { id: true, billingPausedOn: true }, with: { cancelRequests: request } },
    },
    orderBy: { id: "asc" },
  });
});
type Service = Upgrades.Renewed<Effect.Success<ReturnType<typeof findServices>>[number]>;

/** Whether the end that was asked for comes before anything would be due again on a day. */
const isEnding = ({ cancelRequests }: Pick<Service, "cancelRequests">, nextDue: CalendarDate.CalendarDate | null) =>
  Array.some(cancelRequests, ({ endsOn }) => nextDue === null || endsOn <= nextDue);

/** Whether its time stands still, or that of the service that it is an add-on for. */
const isPaused = ({ billingPausedOn, parent }: Service): boolean =>
  billingPausedOn !== null || (parent !== null && parent.billingPausedOn !== null);

/** Whether an add-on is paid for together with its service, and goes on as long as that does. */
const isWith = (addon: Service, service: Service): boolean =>
  addon.parentId === service.id &&
  addon.cycle === service.cycle &&
  addon.nextDue === service.nextDue &&
  !isEnding(addon, addon.nextDue);

/** What will be on an invoice, when that is issued, and when it is due. */
interface Coming {
  readonly invoicedOn: CalendarDate.CalendarDate;
  readonly day: CalendarDate.CalendarDate;
  readonly line: Tax.Line;
}

/** Taxes together what is due on the same day. */
const taxed = ({ taxes }: Pricing.Buyer, all: ReadonlyArray<Coming>): Known["coming"] =>
  Array.map(Record.values(Array.groupBy(all, Struct.get("day"))), (same) => ({
    ...Struct.pick(same[0], ["invoicedOn", "day"]),
    amount: Tax.compute(taxes, Array.map(same, Struct.get("line"))).total,
  }));

/** What a service costs from the day on up to which it is paid for. Nothing if it is never due again. */
const priced = Effect.fnUntraced(function* (service: Service, buyer: Pricing.Buyer, goesOn: boolean) {
  const { nextDue: day } = service;
  const of = yield* Renewals.repeated(service);
  if (Option.isNone(of) || Predicate.isNull(day)) return Option.none();
  const { kind, next, start } = of.value;
  const invoicedOn = yield* Renewals.invoicedOn;
  const periods = (
    from: CalendarDate.CalendarDate,
    last: CalendarDate.CalendarDate,
    endsOn: CalendarDate.CalendarDate | null,
  ) =>
    Renewals.pricedPeriods(
      service,
      buyer,
      Renewals.periodsUntil(Renewals.lastStart([service.completesOn, endsOn], last), from, next),
      endsOn,
    );
  // An end that was asked for can be taken back, so what the next period would cost is told until it comes.
  const [first] = yield* periods(day, day, yield* Services.agreedEndOf(service));
  if (first === undefined) return Option.none();
  const isComing = goesOn && Predicate.isNotNull(start);
  const coming = isComing ? yield* periods(start, yield* reached, yield* Services.lastDayOf(service)) : [];
  return Option.some({
    day,
    next: first.line,
    coming: Array.map(coming, ({ line }): Coming => ({
      invoicedOn: invoicedOn(kind, line.period.start),
      day: line.period.start,
      line,
    })),
  });
});

const services = Effect.fnUntraced(function* (lines: ReadonlyArray<Line>, buyer: Pricing.Buyer, only?: ServiceId) {
  const { settings } = yield* Office;
  const all = Array.filter(yield* Upgrades.asRenewed(yield* findServices(only)), (service) => !isPaused(service));
  const [addons, mains] = Array.partition(all, (service) =>
    Array.some(all, (other) => isWith(service, other)) ? Result.succeed(service) : Result.fail(service),
  );
  return yield* Effect.forEach(
    mains,
    Effect.fnUntraced(function* (service) {
      const { cycle, gateway, parent, quantity } = service;
      const together = [service, ...Array.filter(addons, (addon) => isWith(addon, service))];
      const isWithParent = parent !== null && isEnding(parent, service.nextDue);
      const isAutomatic = !isEnding(service, service.nextDue) && !isWithParent;
      const parts = Array.getSomes(yield* Effect.forEach(together, (each) => priced(each, buyer, isAutomatic)));
      const [first] = parts;
      if (first === undefined || !Cycle.isRecurring(cycle)) return [];
      const isAhead = yield* Renewals.ahead(service, buyer).pipe(
        Effect.as(true),
        Effect.catchTag("Refused", () => Effect.succeed(false)),
      );
      return [
        {
          what: {
            _tag: "Service",
            ...serviceName(service),
            quantity,
            cycle,
            addons: Array.map(Array.drop(together, 1), serviceName),
          },
          day: first.day,
          isAutomatic,
          // What staff have decided, its customer cannot take back.
          isChangeable:
            settings.cancellation &&
            !isWithParent &&
            Array.every(service.cancelRequests, ({ cause }) => cause === "wish"),
          isAhead,
          gateway,
          owed: byInvoice(Array.filter(lines, ({ about }) => Array.some(together, ({ id }) => id === about))),
          coming: taxed(buyer, Array.flatMap(parts, Struct.get("coming"))),
          next: Tax.compute(buyer.taxes, Array.map(parts, Struct.get("next"))),
        } satisfies Known,
      ];
    }),
  );
});

const domains = Effect.fnUntraced(function* (lines: ReadonlyArray<Line>, buyer: Pricing.Buyer, only?: DomainId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const office = yield* Office;
  const { settings } = office;
  const isReached = yield* Reach.ofDomains;
  const all = yield* read.query.domains.findMany({
    where: {
      id: given(only),
      customerId: customer.id,
      status: { in: [...LiveDomainStatus.literals] },
      RAW: (domain) => given(isReached(domain)),
    },
    with: { ...Renewals.withBilled("any"), ...withPlanned },
    orderBy: { id: "asc" },
  });
  const extensionOf = yield* Renewals.extensionsOf(all, buyer);
  const invoicedOn = yield* Renewals.invoicedOn;
  const last = yield* reached;
  return yield* Effect.forEach(
    all,
    Effect.fnUntraced(function* (domain) {
      const { autoRenew, gateway, id, name, nextDue: day, planned, recurringAmount, status, years } = domain;
      const extension = yield* extensionOf(domain);
      const linesFor = (period: Cycle.Period) =>
        Renewals.domainLines(domain, extension, buyer, {
          amount: due(agreedFor(recurringAmount, planned, period.start), buyer.terms, { taxable: settings.taxDomains }),
          period,
          years,
        });
      // Who wants a domain back from redemption has to say so, as that costs much more.
      const isChangeable = status !== "redemption";
      const isAutomatic = autoRenew && isChangeable;
      const { limits, next, start } = Renewals.repeatedDomain(domain);
      const periods =
        isAutomatic && Predicate.isNotNull(start)
          ? Renewals.periodsUntil(Renewals.lastStart(limits, last), start, next)
          : [];
      const { offers } = yield* Renewals.offersFor(domain, extension, buyer, office);
      return {
        what: { _tag: "Domain", id, name, years },
        day,
        isAutomatic,
        isChangeable,
        isAhead: Array.isReadonlyArrayNonEmpty(offers),
        gateway,
        owed: byInvoice(Array.filter(lines, ({ about }) => about === id)),
        coming: taxed(
          buyer,
          Array.flatten(
            yield* Effect.forEach(periods, (period) =>
              Effect.map(
                linesFor(period),
                Array.map((line): Coming => ({
                  invoicedOn: invoicedOn("domains", period.start),
                  day: CalendarDate.addDays(period.start, -settings.domainsDueBefore),
                  line,
                })),
              ),
            ),
          ),
        ),
        next: Tax.compute(buyer.taxes, yield* linesFor({ start: day, end: CalendarDate.addYears(day, years) })),
      } satisfies Known;
    }),
  );
});

/** What the daily work of a day invoices again, and what that comes to for the account with its taxes. */
export const issuedBy = Effect.fn("Outlook.issuedBy")(function* (day: CalendarDate.CalendarDate) {
  const { customer } = yield* Account;
  const buyer = yield* Pricing.buyerOf(customer);
  const repeated = [...Array.flatten(yield* services([], buyer)), ...(yield* domains([], buyer))];
  const issued = Array.flatMap(repeated, ({ coming, isAutomatic, what }) => {
    const comes = isAutomatic ? Array.filter(coming, ({ invoicedOn }) => invoicedOn <= day) : [];
    return Array.isReadonlyArrayNonEmpty(comes) ? [{ what, comes }] : [];
  });
  const all = Array.sort(Array.flatMap(issued, Struct.get("comes")), byDay);
  return {
    renews: Array.map(issued, Struct.get("what")),
    total: Amount.sumAll(Array.map(all, Struct.get("amount"))),
    dueOn: Option.getOrNull(Option.map(Array.head(all), ({ day: first }) => first)),
  };
});

const rounded = (amount: number) => Amount.Amount.make(Number.round(amount, 0));

const monthsOf = Renewing.match({ Service: ({ cycle }) => Cycle.monthsOf(cycle), Domain: ({ years }) => 12 * years });

/** What a month of all that renews itself comes to for somebody, however often it is invoiced, and the taxes among it. */
export const monthFor = Effect.fn("Outlook.monthFor")(function* (buyer: Pricing.Buyer) {
  const all = [...Array.flatten(yield* services([], buyer)), ...(yield* domains([], buyer))];
  const monthly = (part: "tax1" | "tax2" | "total") =>
    pipe(
      Array.filter(all, Struct.get("isAutomatic")),
      Array.map(({ next, what }) => next[part] / monthsOf(what)),
      Number.sumAll,
    );
  return { taxes: rounded(monthly("tax1") + monthly("tax2")), total: rounded(monthly("total")) };
});

/** What the account pays for again, as far as whoever asks may see it. */
const paidAgain = Effect.fnUntraced(function* (sees: (needed: ContactPermission) => boolean) {
  const { customer } = yield* Account;
  const buyer = yield* Pricing.buyerOf(customer);
  const lines = yield* owed;
  const seen = <E, R>(needed: ContactPermission, parts: Effect.Effect<ReadonlyArray<Known>, E, R>) =>
    sees(needed) ? parts : Effect.succeed([]);
  return [
    ...(yield* seen("services", Effect.map(services(lines, buyer), Array.flatten))),
    ...(yield* seen("domains", domains(lines, buyer))),
  ];
});

const seenBy = (session: CustomerSession) => paidAgain((needed) => mayAccess(session, needed));

/** The same for them, what is due first before the rest. */
export const view = Effect.fn("Outlook.view")(function* (session: CustomerSession, { first }: OutlookFilter) {
  const billing = yield* billingFor(session);
  const all = Array.sort(yield* seenBy(session), byDay);
  return {
    entries: yield* Effect.forEach(first === undefined ? all : Array.take(all, first), (known) =>
      entryOf(known, billing),
    ),
    count: all.length,
  } satisfies Outlook;
});

/** The next invoice that will be issued by itself for each of them, and by what it can be charged, one after the other. */
export const invoiced = Effect.fn("Outlook.invoiced")(function* (session: CustomerSession) {
  const chargedFor = yield* Payments.chargedFor(session);
  return Array.flatMap(yield* seenBy(session), ({ coming, gateway, isAutomatic, what }) =>
    isAutomatic
      ? Array.map(Array.take(coming, 1), (each) => ({
          ...each,
          what,
          methods: chargedFor(gateway, each.amount, what.id),
        }))
      : [],
  );
});

/** The day on which something of the account is invoiced again by itself, whoever may see what it is. */
export const renewedOn = Effect.gen(function* () {
  const known = yield* paidAgain(Function.constTrue);
  const days = Array.flatMap(known, ({ coming, isAutomatic }) =>
    isAutomatic ? Array.map(Array.take(coming, 1), Struct.get("invoicedOn")) : [],
  );
  return Array.isReadonlyArrayNonEmpty(days) ? Array.min(days, Order.String) : null;
}).pipe(Effect.withSpan("Outlook.renewedOn"));

/** The day on which the account gets its next invoice by itself, for staff, who also know what else they have planned. */
export const nextInvoiceOn = Effect.gen(function* () {
  const days = Array.filter([yield* renewedOn, yield* Billables.nextDay], Predicate.isNotNull);
  return Array.isReadonlyArrayNonEmpty(days) ? Array.min(days, Order.String) : null;
}).pipe(Effect.withSpan("Outlook.nextInvoiceOn"));

/** What is paid for a service next, with the add-ons that are due together with it. Nothing if it is never due again. */
export const ofService = Effect.fn("Outlook.ofService")(function* (session: CustomerSession, id: ServiceId) {
  const { customer } = yield* Account;
  const found = Array.flatten(yield* services(yield* owed, yield* Pricing.buyerOf(customer), id));
  const own = Array.findFirst(found, ({ what }) => what.id === id);
  return Option.isNone(own) ? null : yield* entryOf(own.value, yield* billingFor(session));
});

/**
 * What a period of a service costs now with the add-ons that are billed as often, with the taxes among it, and the next invoice
 * for it that comes by itself.
 */
export const costOf = Effect.fn("Outlook.costOf")(function* (id: ServiceId) {
  const { customer } = yield* Account;
  const buyer = yield* Pricing.buyerOf(customer);
  // The plan that it gets later says nothing of what it costs until then.
  const all = Array.map(yield* findServices(id), (service) => ({ ...service, changesOn: null }));
  const own = Array.findFirst(all, (service) => service.id === id);
  if (Option.isNone(own)) return { cost: null, next: null };
  const together = Array.filter(
    all,
    (service) => service.cycle === own.value.cycle && !isEnding(service, service.nextDue),
  );
  const parts = Array.getSomes(yield* Effect.forEach(together, (each) => priced(each, buyer, false)));
  const { tax1, tax2, total } = Tax.compute(buyer.taxes, Array.map(parts, Struct.get("next")));
  const known = Array.flatten(yield* services([], buyer, id));
  const [next] = Option.match(
    Array.findFirst(known, ({ what }) => what.id === id),
    { onNone: () => [], onSome: Struct.get("coming") },
  );
  return {
    cost: Array.isReadonlyArrayEmpty(parts)
      ? null
      : { total: yield* accountMoney(total), taxes: yield* accountMoney(Amount.sum(tax1, tax2)) },
    next: next === undefined ? null : { ...next, amount: yield* accountMoney(next.amount) },
  };
});

/** What is paid for a domain next. Nothing if it is not here, or not any more. */
export const ofDomain = Effect.fn("Outlook.ofDomain")(function* (session: CustomerSession, id: DomainId) {
  const { customer } = yield* Account;
  const [own] = yield* domains(yield* owed, yield* Pricing.buyerOf(customer), id);
  return own === undefined ? null : yield* entryOf(own, yield* billingFor(session));
});

const titles = ["source", "product", "domain", "cycle", "nextDue", "gateway", "autoRenew", "amount"] as const;

const nothing: Cell = { _tag: "Nothing" };

const cellsOf = ({ day, isAutomatic, method, price, what }: OutlookEntry): Record<(typeof titles)[number], Cell> => ({
  ...(what._tag === "Domain"
    ? {
        source: { _tag: "Source", value: "domain" },
        product: nothing,
        domain: { _tag: "Domain", value: what.name },
        cycle: { _tag: "Term", value: what.years },
      }
    : {
        source: { _tag: "Source", value: "product" },
        product: { _tag: "Text", value: what.product },
        domain: what.domain === null ? nothing : { _tag: "Domain", value: what.domain },
        cycle: { _tag: "Term", value: what.cycle },
      }),
  nextDue: { _tag: "Day", value: day },
  gateway: method === null ? nothing : { _tag: "Text", value: method.name === "" ? method.label : method.name },
  autoRenew: { _tag: "Answer", value: isAutomatic },
  amount: { _tag: "Money", value: price },
});

/** The same as a file for a spreadsheet. */
export const file = Effect.fn("Outlook.file")(function* (session: CustomerSession) {
  const { entries } = yield* view(session, {});
  return yield* OwnFiles.table(session, "renewals", titles, () => Array.map(entries, cellsOf));
});
