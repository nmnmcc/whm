/**
 * What comes next for invoices that are unpaid, if nobody pays them: how they
 * are to be paid, and what the daily work does about them on which day. The
 * days are those of `Pursuit`, by which the daily work goes as well.
 */
import { Array, Effect, HashMap, Option, Order, pipe, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { waitsUntil } from "#domain/Hold";
import type { CustomerId, InvoiceId, ServiceId } from "#domain/Ids";
import type { InvoiceWay } from "#domain/Invoices";
import { hasEnded } from "#domain/Payments";
import { chargeDays, following, givenUpOn, lateBy, noticeDays, type Pursuit, reachedBy } from "#domain/Pursuit";
import type { Settings } from "#domain/Settings";
import type { Planned } from "#domain/Simulation";
import { isLiveDomain, isLiveService, isRunningService } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import { quietUntil, serviceIn } from "./LateServices.ts";
import * as Ledger from "./Ledger.ts";
import * as Mergers from "./Mergers.ts";
import { Account, asked, Office } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import { movedBy, ofPostponements } from "./Postponements.ts";
import * as Services from "./Services.ts";
import * as Ways from "./Ways.ts";

const ofLate = {
  with: {
    parent: { columns: { status: true } },
    postponements: ofPostponements,
    product: { columns: { suspendsParent: true } },
  },
} as const;

/** What of a customer decides on what is done about an invoice that they do not pay. */
const ofDebtor = {
  columns: {
    currency: true,
    groupId: true,
    chargeExempt: true,
    chargeLimit: true,
    lateFeeExempt: true,
    noticeExempt: true,
    overdueExempt: true,
  },
  with: {
    group: { columns: { overdueExempt: true } },
    payMethods: { ...Payments.inTurn, columns: { id: true, gateway: true, label: true, expires: true } },
  },
} as const;

/**
 * Those among some invoices that are unpaid, with everything on which it depends what comes next for them. Of what their
 * customers have left to pay with, each has only what can pay for it.
 */
export const find = Effect.fnUntraced(function* (
  which:
    | { readonly id: { readonly in: Array<InvoiceId> } }
    | { readonly customerId: { readonly in: Array<CustomerId> } },
) {
  const { read } = yield* Database;
  const found = yield* read.query.invoices.findMany({
    where: { ...which, status: "unpaid" },
    with: {
      customer: ofDebtor,
      items: {
        where: { standing: "billed" },
        with: {
          service: ofLate,
          upgrade: { with: { service: ofLate } },
          meter: { with: { service: ofLate } },
          domain: { columns: { expiresOn: true, status: true } },
        },
      },
      orders: {
        columns: { status: true },
        with: { postponements: ofPostponements, services: { columns: { status: true } } },
      },
      postponements: ofPostponements,
    },
  });
  const pays = yield* Mergers.payingAmong(Array.map(found, ({ customerId }) => customerId));
  return Array.map(found, (invoice) => ({
    ...invoice,
    customer: {
      ...invoice.customer,
      payMethods: Array.filter(invoice.customer.payMethods, ({ id }) => pays(invoice.customerId, id, invoice.id)),
    },
  }));
});
export type Found = Effect.Success<ReturnType<typeof find>>[number];
type PayMethod = Found["customer"]["payMethods"][number];
type Service = Services.Service;

type Item = Pick<
  Found["items"][number],
  "domain" | "domainId" | "kind" | "meter" | "service" | "serviceId" | "upgrade" | "upgradeId"
>;

/** What decides on what is done about an invoice. One that is not issued yet has it as well. */
export type Pursued = Pick<
  Found,
  "credit" | "customer" | "dueOn" | "hold" | "issuedOn" | "orders" | "owed" | "paid" | "postponements"
> & { readonly items: ReadonlyArray<Item> };

/** The services that an invoice is for, each with the day since which it is late. */
export const lateServices = ({ dueOn, items }: Pick<Pursued, "dueOn" | "items">) =>
  Array.flatMap(items, (item) => {
    const service = serviceIn(item);
    if (service === null) return [];
    const { kind, upgrade } = item;
    const since = Services.lateSince(service, { appliedOn: upgrade?.appliedOn ?? null, dueOn, kind });
    return Predicate.isNull(since) ? [] : [{ service, since }];
  });

/** Whether nothing of a customer is suspended because it is not paid. */
const isSpared = ({ customer: { group, overdueExempt } }: Pick<Pursued, "customer">) =>
  overdueExempt || group?.overdueExempt === true;

/** What staff have suspended themselves they also end themselves. */
const isSuspended = ({ status, suspension }: Service) => status === "suspended" && suspension?._tag === "Overdue";

/** The day on which a service is suspended that is late. There is none if it goes on. */
const suspensionDay = (
  { overdueExempt, spareUntil }: Service,
  since: CalendarDate.CalendarDate,
  suspendAfter: number | null,
): ReadonlyArray<CalendarDate.CalendarDate> => {
  if (suspendAfter === null || overdueExempt) return [];
  const late = lateBy(since, suspendAfter);
  // On the last day that a service is spared it still runs.
  return [spareUntil === null ? late : CalendarDate.max(late, CalendarDate.addDays(spareUntil, 1))];
};

/** A service that is suspended or ended on a day for what it is late with since another one. */
export interface Stop {
  readonly id: ServiceId;
  readonly since: CalendarDate.CalendarDate;
  readonly on: CalendarDate.CalendarDate;
}

/** The services of an invoice that are suspended for it. There are none if all of them go on. */
const suspensions = (invoice: Pursued, suspendAfter: number | null): ReadonlyArray<Stop> =>
  isSpared(invoice)
    ? []
    : Array.flatMap(lateServices(invoice), ({ service, since }) => {
        if (service.status !== "active") return [];
        const { id, parent, parentId, product } = service;
        // Some services do not run without an add-on.
        const isNeeded = product?.suspendsParent === true && parent !== null && isRunningService(parent.status);
        const stopped = isNeeded && parentId !== null ? [id, parentId] : [id];
        return Array.flatMap(suspensionDay(service, since, suspendAfter), (on) =>
          Array.map(stopped, (each) => ({ id: each, since, on })),
        );
      });

const terminations = (invoice: Pursued, terminateAfter: number | null): ReadonlyArray<Stop> =>
  terminateAfter === null
    ? []
    : Array.flatMap(lateServices(invoice), ({ service, since }) =>
        isSuspended(service)
          ? [{ id: service.id, since, on: movedBy(service.postponements, "terminate")(lateBy(since, terminateAfter)) }]
          : [],
      );

/** The days on which an invoice is given up, and with it an order that waits for its payment. */
const cancellations = (
  { credit, dueOn, items, orders, paid, postponements }: Pursued,
  settings: Settings,
): ReadonlyArray<CalendarDate.CalendarDate> => {
  const { cancelInvoicesAfter } = settings;
  const goesOn = Array.some(
    items,
    ({ domainId, serviceId, upgradeId }) => domainId !== null || serviceId !== null || upgradeId !== null,
  );
  const waiting = Array.filter(
    orders,
    ({ services, status }) => status === "pending" && !Array.some(services, (service) => isLiveService(service.status)),
  );
  return [
    ...(cancelInvoicesAfter === null || goesOn || paid !== 0 || credit !== 0
      ? []
      : [movedBy(postponements, "give_up")(lateBy(dueOn, cancelInvoicesAfter))]),
    ...Array.flatMap(waiting, (order) =>
      Array.map(Array.fromNullishOr(givenUpOn(dueOn, settings)), movedBy(order.postponements, "withdraw")),
    ),
  ];
};

const daysOf = Array.map(({ on }: Stop) => on);

const byDay = Order.mapInput(Order.String, ({ on }: Planned) => on);

/** Somebody else pursues it, so that wsctl sends and charges nothing. */
const isLeft = ({ hold }: Pick<Pursued, "hold">) => hold !== null && waitsUntil(hold) === null;

/** The first day on which something is done about it. While the money for it is waited for, nothing is. */
const resumedOn = ({ hold }: Pick<Pursued, "hold">, today: CalendarDate.CalendarDate): CalendarDate.CalendarDate => {
  const until = waitsUntil(hold);
  return until === null ? today : CalendarDate.max(today, CalendarDate.addDays(until, 1));
};

/** The first day on which its customer is reminded of it, as staff may put that off, or spare all that it is for without a word. */
const remindedFrom = (invoice: Pick<Pursued, "hold" | "items" | "postponements">, today: CalendarDate.CalendarDate) => {
  const from = movedBy(invoice.postponements, "remind")(resumedOn(invoice, today));
  const until = quietUntil(Array.map(invoice.items, serviceIn));
  return until === null ? from : CalendarDate.max(from, CalendarDate.addDays(until, 1));
};

/** What is done first about an invoice, or happens to what it is for. Of what falls on one day it is the gravest. */
const nextOf = (invoice: Found, isCharged: boolean, { settings, today }: Office["Service"]): Pursuit | null => {
  const { customer, dueOn, issuedOn, items, owed } = invoice;
  const from = resumedOn(invoice, today);
  const at = (step: Pursuit["step"], days: ReadonlyArray<CalendarDate.CalendarDate | null>): ReadonlyArray<Pursuit> =>
    Array.flatMap(days, (on) => (on === null ? [] : [{ step, on: CalendarDate.max(on, from) }]));
  const notices = noticeDays(dueOn, settings);
  // The mail with the invoice stands for the notices of the days before.
  const next = following(notices, Math.max(invoice.remindersSent, reachedBy(notices, issuedOn)));
  const notice = next === null ? null : CalendarDate.max(next, remindedFrom(invoice, today));
  const isLate = notice !== null && notice > dueOn;
  const steps = [
    ...at("termination", daysOf(terminations(invoice, settings.terminateAfter))),
    ...at("suspension", daysOf(suspensions(invoice, settings.suspendAfter))),
    ...(isLeft(invoice)
      ? []
      : [
          ...at("cancellation", cancellations(invoice, settings)),
          ...at("charge", isCharged && owed ? [following(chargeDays(dueOn, settings), invoice.chargesTried)] : []),
          ...at(
            "late_fee",
            settings.lateFee !== null && owed && !invoice.lateFeeAdded && !customer.lateFeeExempt
              ? [movedBy(invoice.postponements, "late_fee")(lateBy(dueOn, settings.lateFee.after))]
              : [],
          ),
          ...at(isLate ? "notice" : "reminder", isLate && customer.noticeExempt ? [] : [notice]),
        ]),
    ...Array.flatMap(items, ({ domain }): ReadonlyArray<Pursuit> =>
      domain !== null && isLiveDomain(domain.status) && domain.expiresOn !== null && domain.expiresOn >= today
        ? [{ step: "expiry", on: domain.expiresOn }]
        : [],
    ),
  ];
  return Option.getOrNull(Array.head(Array.sort(steps, byDay)));
};

const planned = (step: Planned["step"], days: ReadonlyArray<CalendarDate.CalendarDate>): ReadonlyArray<Planned> =>
  Array.map(Array.dedupe(days), (on) => ({ step, on }));

/**
 * Everything that is done about an invoice if nobody ever pays it, by whatever rules, since it was issued. What was done
 * already is among it, as it would have been by these rules, and what falls into a wait for the money is done after it.
 */
export const plan = (
  invoice: Pursued,
  isCharged: boolean,
  settings: Settings,
  today: CalendarDate.CalendarDate,
): ReadonlyArray<Planned> => {
  const { customer, dueOn, issuedOn, items, owed } = invoice;
  const from = resumedOn(invoice, today);
  const notBefore = (first: CalendarDate.CalendarDate) => (on: CalendarDate.CalendarDate) =>
    on < today ? on : CalendarDate.max(on, first);
  const pursued = (step: Planned["step"], days: ReadonlyArray<CalendarDate.CalendarDate>) =>
    planned(step, Array.map(days, notBefore(from)));
  // The mail with the invoice stands for the notices of the days before.
  const notices = pipe(
    noticeDays(dueOn, settings),
    Array.filter((day) => day > issuedOn),
    Array.map(notBefore(remindedFrom(invoice, today))),
  );
  const { suspendAfter, terminateAfter } = settings;
  const ends = isSpared(invoice)
    ? []
    : Array.flatMap(lateServices(invoice), ({ service, since }) =>
        service.status === "active" || isSuspended(service)
          ? Array.map(suspensionDay(service, since, suspendAfter), (suspension) => ({
              suspension,
              // Nothing is ended that was not suspended before.
              termination:
                terminateAfter === null
                  ? []
                  : [
                      CalendarDate.max(
                        suspension,
                        movedBy(service.postponements, "terminate")(lateBy(since, terminateAfter)),
                      ),
                    ],
            }))
          : [],
      );
  return Array.sort(
    [
      ...planned("invoice", [issuedOn]),
      ...(isLeft(invoice)
        ? []
        : [
            ...planned(
              "reminder",
              Array.filter(notices, (day) => day <= dueOn),
            ),
            ...pursued(
              "charge",
              isCharged && owed ? Array.map(chargeDays(dueOn, settings), (day) => CalendarDate.max(day, issuedOn)) : [],
            ),
            ...planned("notice", customer.noticeExempt ? [] : Array.filter(notices, (day) => day > dueOn)),
            ...pursued(
              "late_fee",
              settings.lateFee !== null && owed && !customer.lateFeeExempt
                ? [movedBy(invoice.postponements, "late_fee")(lateBy(dueOn, settings.lateFee.after))]
                : [],
            ),
            ...pursued("cancellation", cancellations(invoice, settings)),
          ]),
      ...pursued("suspension", Array.map(ends, Struct.get("suspension"))),
      ...pursued("termination", Array.flatMap(ends, Struct.get("termination"))),
      ...planned(
        "expiry",
        Array.flatMap(items, ({ domain }) =>
          domain !== null && isLiveDomain(domain.status) && domain.expiresOn !== null ? [domain.expiresOn] : [],
        ),
      ),
    ],
    byDay,
  );
};

/** With what so much is paid that a customer has left for that, if there is anything. */
const methodFor = (
  { amount, customer, gateway }: Pick<Found, "customer" | "gateway"> & { readonly amount: Amount.Amount },
  inUse: ReadonlyArray<Ways.WayInUse>,
  today: CalendarDate.CalendarDate,
) => Payments.methodsAmong(customer.payMethods, { payer: customer, gateway, amount }, inUse, today)[0];

const methodOf = (invoice: Found, inUse: ReadonlyArray<Ways.WayInUse>, today: CalendarDate.CalendarDate) =>
  methodFor({ ...invoice, amount: Ledger.balanceOf(invoice) }, inUse, today);

/** Whether an invoice is charged by itself. */
export const isCharged = (
  invoice: Found,
  inUse: ReadonlyArray<Ways.WayInUse>,
  today: CalendarDate.CalendarDate,
): boolean =>
  Payments.isCharged(invoice.customer, Ledger.balanceOf(invoice)) && methodOf(invoice, inUse, today) !== undefined;

/** How an unpaid invoice is to be paid, and what comes next if it is not. */
export interface Ahead {
  readonly way: InvoiceWay | null;
  readonly next: Pursuit | null;
}

/** How something is paid: with what the customer has left for that, if there is any, or in the way that was chosen. */
export const wayOf = (
  method: Pick<PayMethod, "expires" | "gateway" | "label"> | undefined,
  gateway: InvoiceWay["gateway"] | null,
  today: CalendarDate.CalendarDate,
): InvoiceWay | null => {
  if (method === undefined) return gateway === null ? null : { gateway, method: null };
  return { gateway: method.gateway, method: { label: method.label, isEnded: hasEnded(method, today) } };
};

/** What is ahead of those that are unpaid. The others are not in it. */
export const of = Effect.fn("Ahead.of")(function* (ids: ReadonlyArray<InvoiceId>) {
  const office = yield* Office;
  const inUse = yield* Ways.inUse;
  const found = yield* find({ id: { in: [...ids] } });
  return HashMap.fromIterable(
    Array.map(found, (invoice): readonly [InvoiceId, Ahead] => {
      return [
        invoice.id,
        {
          way: wayOf(methodOf(invoice, inUse, office.today), invoice.gateway, office.today),
          next: nextOf(invoice, isCharged(invoice, inUse, office.today), office),
        },
      ];
    }),
  );
});

/** The next invoice for a service that is not issued yet: when it will be, and on which day it is due. */
export interface Coming {
  readonly invoicedOn: CalendarDate.CalendarDate;
  readonly day: CalendarDate.CalendarDate;
}

/**
 * How a service of the account is paid, the unpaid invoice for it that is due first, and what is done if nobody pays that,
 * or else the next one that comes.
 */
export const ofService = Effect.fn("Ahead.ofService")(function* (id: ServiceId, coming: Coming | null) {
  const { read } = yield* Database;
  const { customer: whose } = yield* Account;
  const { settings, today } = yield* Office;
  const inUse = yield* Ways.inUse;
  const { customer: kept, ...service } = yield* asked(
    read.query.services.findFirst({
      where: { id, customerId: whose.id },
      with: { ...ofLate.with, customer: ofDebtor },
    }),
  );
  const pays = yield* Mergers.payingFor(whose.id);
  const customer = { ...kept, payMethods: Array.filter(kept.payMethods, (method) => pays(method.id, id)) };
  const invoices = Array.sortWith(yield* find({ customerId: { in: [whose.id] } }), Struct.get("dueOn"), Order.String);
  const unpaid = Array.findFirst(invoices, ({ items }) => Array.some(items, (item) => serviceIn(item)?.id === id));
  const next = (each: Coming): Pursued => ({
    customer,
    issuedOn: each.invoicedOn,
    dueOn: each.day,
    items: [
      {
        kind: "service",
        service,
        serviceId: id,
        domain: null,
        domainId: null,
        meter: null,
        upgrade: null,
        upgradeId: null,
      },
    ],
    orders: [],
    postponements: [],
    hold: null,
    owed: true,
    paid: Amount.zero,
    credit: Amount.zero,
  });
  const invoice = Option.orElse(unpaid, () => Option.map(Option.fromNullOr(coming), next));
  const { gateway } = Option.getOrElse(unpaid, () => service);
  // How much an invoice that is not issued yet comes to is not known.
  const owed = Option.match(unpaid, { onNone: () => Amount.zero, onSome: Ledger.balanceOf });
  const method = methodFor({ customer, gateway, amount: owed }, inUse, today);
  const isAutomatic = method !== undefined && Payments.isCharged(customer, owed);
  const unpaidFrom = Array.flatMap(invoices, ({ items }) =>
    Array.flatMap(items, ({ kind, periodStart, serviceId }) =>
      kind === "service" && serviceId === id && periodStart !== null ? [periodStart] : [],
    ),
  );
  return {
    way: wayOf(method, service.gateway, today),
    isCharged: isAutomatic,
    paidUntil: Array.match(unpaidFrom, {
      onEmpty: () => service.nextDue,
      onNonEmpty: (days) => Array.min(days, Order.String),
    }),
    suspendAfter: service.overdueExempt || isSpared({ customer }) ? null : settings.suspendAfter,
    unpaid: Option.getOrNull(unpaid),
    steps: Option.match(invoice, {
      onNone: () => [],
      onSome: (found) =>
        Array.filter(plan(found, isAutomatic, settings, today), ({ on, step }) => on > today || step === "invoice"),
    }),
  };
});

/** What an invoice that stays unpaid costs and ends after today, for its customer, who needs no list of the mails to come. */
export const stepsOf = Effect.fn("Ahead.stepsOf")(function* (id: InvoiceId) {
  const { settings, today } = yield* Office;
  const inUse = yield* Ways.inUse;
  const [invoice] = yield* find({ id: { in: [id] } });
  if (invoice === undefined) return [];
  return Array.flatMap(
    plan(invoice, isCharged(invoice, inUse, today), settings, today),
    ({ on, step }): ReadonlyArray<Pursuit> =>
      step !== "invoice" && step !== "reminder" && step !== "notice" && on > today ? [{ step, on }] : [],
  );
});

/** What costs the customer something, or ends something of theirs. */
const harms: ReadonlyArray<Planned["step"]> = ["late_fee", "suspension", "termination", "cancellation", "expiry"];

/**
 * The days to which a customer can move the next charge of an invoice: from the one on which it would be by itself, and
 * for as long as the operator allows and nothing comes of the delay.
 */
export const chargeSpan = Effect.fn("Ahead.chargeSpan")(function* (id: InvoiceId) {
  const { settings, today } = yield* Office;
  const { postponeDays } = settings;
  const inUse = yield* Ways.inUse;
  const [invoice] = yield* find({ id: { in: [id] } });
  if (invoice === undefined || postponeDays === null || !invoice.owed) return null;
  const { chargesTried, dueOn, hold } = invoice;
  const isMoved = hold?._tag === "Postponed";
  const day = following(chargeDays(dueOn, settings), chargesTried);
  if (day === null || !isCharged(invoice, inUse, today)) return null;
  if (hold !== null && !isMoved) return null;
  // The daily work may be over for today, so that what was put off is not charged before tomorrow.
  const from = CalendarDate.max(day, isMoved ? CalendarDate.addDays(today, 1) : today);
  const until = pipe(
    plan({ ...invoice, hold: null }, true, settings, today),
    Array.filter(({ on, step }) => on > today && Array.contains(harms, step)),
    Array.map(({ on }) => CalendarDate.addDays(on, -1)),
    Array.reduce(CalendarDate.addDays(dueOn, postponeDays), CalendarDate.min),
  );
  return from < until ? { from, until } : null;
});

/** The day on which the daily work suspends the first service of an invoice, by whatever rules. */
export const suspendedOn = (
  invoice: Found,
  suspendAfter: number | null,
  today: CalendarDate.CalendarDate,
): CalendarDate.CalendarDate | null => {
  const days = daysOf(suspensions(invoice, suspendAfter));
  return Array.isReadonlyArrayNonEmpty(days)
    ? CalendarDate.max(resumedOn(invoice, today), Array.min(days, Order.String))
    : null;
};

/** The same by the rules that hold. There is none if all of its services go on. */
export const suspensionOf = Effect.fn("Ahead.suspensionOf")(function* ({ id }: { readonly id: InvoiceId }) {
  const { settings, today } = yield* Office;
  const [invoice] = yield* find({ id: { in: [id] } });
  return invoice === undefined ? null : suspendedOn(invoice, settings.suspendAfter, today);
});

/** Services, each with a day. */
export type Days = HashMap.HashMap<ServiceId, CalendarDate.CalendarDate>;

/** The first day of each service. */
export const earliest = (stops: ReadonlyArray<Pick<Stop, "id" | "on">>): Days =>
  Array.reduce(stops, HashMap.empty<ServiceId, CalendarDate.CalendarDate>(), (days, { id, on }) =>
    HashMap.modifyAt(days, id, (known) => Option.some(Option.isSome(known) && known.value < on ? known.value : on)),
  );

/** What the services of some customers are late with, and when the daily work suspends or ends them if that stays unpaid. */
export const stopsOf = Effect.fn("Ahead.stopsOf")(function* (customers: ReadonlyArray<CustomerId>) {
  const { settings, today } = yield* Office;
  const found = yield* find({ customerId: { in: [...customers] } });
  const inTime = (stops: (invoice: Found) => ReadonlyArray<Stop>) =>
    Array.flatMap(found, (invoice) =>
      Array.map(stops(invoice), (stop) => ({ ...stop, on: CalendarDate.max(stop.on, resumedOn(invoice, today)) })),
    );
  return {
    late: Array.flatMap(found, (invoice) =>
      Array.map(lateServices(invoice), ({ service, since }) => ({ id: service.id, on: since })),
    ),
    suspensions: inTime((invoice) => suspensions(invoice, settings.suspendAfter)),
    terminations: inTime((invoice) => terminations(invoice, settings.terminateAfter)),
  };
});

/** The day on which the daily work suspends each service of some customers if nothing is paid until then. */
export const suspensionsOf = Effect.fn("Ahead.suspensionsOf")(function* (customers: ReadonlyArray<CustomerId>) {
  return earliest((yield* stopsOf(customers)).suspensions);
});
