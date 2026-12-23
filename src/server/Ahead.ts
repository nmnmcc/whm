/**
 * What comes next for invoices that are unpaid, if nobody pays them: how they
 * are to be paid, and what the daily work does about them on which day. The
 * days are those of `Pursuit`, by which the daily work goes as well.
 */
import { Array, Effect, HashMap, Option, Order, Predicate } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { InvoiceId } from "#domain/Ids";
import type { InvoiceWay } from "#domain/Invoices";
import { hasEnded } from "#domain/Payments";
import { chargeDays, following, lateBy, noticeDays, type Pursuit, reachedBy } from "#domain/Pursuit";
import { isLiveDomain, isLiveService } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import { Office } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import * as Services from "./Services.ts";

const find = Effect.fnUntraced(function* (ids: ReadonlyArray<InvoiceId>) {
  const { read } = yield* Database;
  return yield* read.query.invoices.findMany({
    where: { id: { in: [...ids] }, status: "unpaid" },
    with: {
      customer: {
        columns: { chargeExempt: true, lateFeeExempt: true, noticeExempt: true, overdueExempt: true },
        with: {
          group: { columns: { overdueExempt: true } },
          payMethods: { columns: { id: true, gateway: true, isDefault: true, label: true, expires: true } },
        },
      },
      items: {
        where: { standing: "billed" },
        with: {
          service: true,
          upgrade: { with: { service: true } },
          meter: { with: { service: true } },
          domain: { columns: { expiresOn: true, status: true } },
        },
      },
      orders: { columns: { status: true }, with: { services: { columns: { status: true } } } },
    },
  });
});
type Found = Effect.Success<ReturnType<typeof find>>[number];

/** The services that an invoice is for, each with the day since which it is late. */
const lateServices = ({ dueOn, items }: Pick<Found, "dueOn" | "items">) =>
  Array.flatMap(items, ({ kind, meter, service: own, upgrade }) => {
    const service = own ?? upgrade?.service ?? meter?.service;
    if (Predicate.isNullish(service)) return [];
    const since = Services.lateSince(service, { applied: upgrade?.applied ?? null, dueOn, kind });
    return Predicate.isNull(since) ? [] : [{ service, since }];
  });

/** The days on which services of an invoice are suspended. There are none if all of them go on. */
const suspensions = (invoice: Found, suspendAfter: number | null): ReadonlyArray<CalendarDate.CalendarDate> => {
  const { group, overdueExempt } = invoice.customer;
  if (suspendAfter === null || overdueExempt || group?.overdueExempt === true) return [];
  return Array.flatMap(lateServices(invoice), ({ service, since }) => {
    if (service.status !== "active" || service.overdueExempt) return [];
    const late = lateBy(since, suspendAfter);
    const { spareUntil } = service;
    // On the last day that a service is spared it still runs.
    return [spareUntil === null ? late : CalendarDate.max(late, CalendarDate.addDays(spareUntil, 1))];
  });
};

/** What staff have suspended themselves they also end themselves. */
const terminations = (invoice: Found, terminateAfter: number | null): ReadonlyArray<CalendarDate.CalendarDate> =>
  terminateAfter === null
    ? []
    : Array.flatMap(lateServices(invoice), ({ service: { status, suspension }, since }) =>
        status === "suspended" && suspension?._tag === "Overdue" ? [lateBy(since, terminateAfter)] : [],
      );

/** The days on which an invoice is given up, and with it an order that waits for its payment. */
const cancellations = (
  { credit, dueOn, items, orders, paid }: Found,
  { cancelInvoicesAfter, cancelOrdersAfter }: Office["Service"]["settings"],
): ReadonlyArray<CalendarDate.CalendarDate> => {
  const goesOn = Array.some(
    items,
    ({ domainId, serviceId, upgradeId }) => domainId !== null || serviceId !== null || upgradeId !== null,
  );
  const isWaiting = Array.some(
    orders,
    ({ services, status }) => status === "pending" && !Array.some(services, (service) => isLiveService(service.status)),
  );
  return [
    ...(cancelInvoicesAfter === null || goesOn || paid !== 0 || credit !== 0
      ? []
      : [lateBy(dueOn, cancelInvoicesAfter)]),
    ...(cancelOrdersAfter === null || !isWaiting ? [] : [CalendarDate.addDays(dueOn, cancelOrdersAfter)]),
  ];
};

const byDay = Order.mapInput(Order.String, ({ on }: Pursuit) => on);

/** What is done first about an invoice, or happens to what it is for. Of what falls on one day it is the gravest. */
const nextOf = (invoice: Found, isCharged: boolean, { settings, today }: Office["Service"]): Pursuit | null => {
  const { customer, dueOn, hold, issuedOn, items, owed } = invoice;
  const isLeft = hold !== null && hold._tag !== "Payment";
  // While a payment is waited for, nothing is done.
  const from = hold?._tag === "Payment" ? CalendarDate.addDays(hold.until, 1) : today;
  const at = (step: Pursuit["step"], days: ReadonlyArray<CalendarDate.CalendarDate | null>): ReadonlyArray<Pursuit> =>
    Array.flatMap(days, (on) => (on === null ? [] : [{ step, on: CalendarDate.max(on, from) }]));
  const notices = noticeDays(dueOn, settings);
  // The mail with the invoice stands for the notices of the days before.
  const notice = following(notices, Math.max(invoice.remindersSent, reachedBy(notices, issuedOn)));
  const isLate = notice !== null && CalendarDate.max(notice, from) > dueOn;
  const steps = [
    ...at("termination", terminations(invoice, settings.terminateAfter)),
    ...at("suspension", suspensions(invoice, settings.suspendAfter)),
    ...(isLeft
      ? []
      : [
          ...at("cancellation", cancellations(invoice, settings)),
          ...at("charge", isCharged && owed ? [following(chargeDays(dueOn, settings), invoice.chargesTried)] : []),
          ...at(
            "late_fee",
            settings.lateFee !== null && owed && !invoice.lateFeeAdded && !customer.lateFeeExempt
              ? [lateBy(dueOn, settings.lateFee.after)]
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

/** How an unpaid invoice is to be paid, and what comes next if it is not. */
export interface Ahead {
  readonly way: InvoiceWay | null;
  readonly next: Pursuit | null;
}

/** What is ahead of those that are unpaid. The others are not in it. */
export const of = Effect.fn("Ahead.of")(function* (ids: ReadonlyArray<InvoiceId>) {
  const office = yield* Office;
  const usable = yield* Payments.available;
  const found = yield* find(ids);
  return HashMap.fromIterable(
    Array.map(found, (invoice): readonly [InvoiceId, Ahead] => {
      const { customer, gateway } = invoice;
      const method = Payments.methodAmong(customer.payMethods, gateway, usable);
      return [
        invoice.id,
        {
          way:
            method !== undefined
              ? {
                  gateway: method.gateway,
                  method: { label: method.label, isEnded: hasEnded(method, office.today) },
                }
              : gateway === null
                ? null
                : { gateway, method: null },
          next: nextOf(invoice, method !== undefined && !customer.chargeExempt, office),
        },
      ];
    }),
  );
});

/**
 * The day on which the daily work suspends the first service of an unpaid
 * invoice if nobody pays until then. There is none if all of them go on.
 */
export const suspensionOf = Effect.fn("Ahead.suspensionOf")(function* ({ id }: { readonly id: InvoiceId }) {
  const { settings, today } = yield* Office;
  const days = Array.flatMap(yield* find([id]), (invoice) => suspensions(invoice, settings.suspendAfter));
  return Array.isReadonlyArrayNonEmpty(days) ? CalendarDate.max(today, Array.min(days, Order.String)) : null;
});
