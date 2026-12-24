/**
 * The end of services. Customers ask for it as far as the operator lets them, and staff decide on it, each for a day.
 * Until then it can be taken back. Nothing is billed beyond that day, and staff can have what is paid for longer become
 * credit.
 */
import { and, eq, sql } from "drizzle-orm";
import { Array, Effect, pipe, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { due } from "#domain/Discount";
import type { ServiceId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import * as Proration from "#domain/Proration";
import type {
  Cancellation,
  CancelRequestEntry,
  CancelRequestFilter,
  EndingQuote,
  EndingQuotes,
  ServiceEnding,
} from "#domain/Services";
import { isLiveService } from "#domain/Vocabulary";

import { Actor } from "./Actor.ts";
import * as Corrections from "./Corrections.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after } from "./database/Search.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer, mailStaff, provision } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { Account, accountMoney, accountWording, asked, auditAccount, first, known, Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import { itemTaxable, ofName, ofService, serviceName } from "./Reference.ts";
import * as Services from "./Services.ts";

const { cancelRequests } = tables;

/** What was asked for and has not come yet. */
export const openOf = Effect.fn("Endings.openOf")(function* (id: ServiceId) {
  const { read } = yield* Database;
  return yield* read.query.cancelRequests.findFirst({ where: { serviceId: id, done: false } });
});

const liveOf = Effect.fnUntraced(function* (id: ServiceId) {
  const service = yield* Services.serviceOf(id);
  return isLiveService(service.status) ? service : yield* Ledger.refuse("service_not_active");
});

/**
 * Has a service end on the day that `noted` writes down, and tells its customer of that with a mail, if there is one about
 * it. What is unpaid for the time after it comes off the invoices, and so does all that is unpaid if the service goes no
 * longer than it is paid for. Its add-ons end with it.
 */
const end = Effect.fnUntraced(function* <E>(
  service: Services.Service,
  { endsOn, stopDomain }: Pick<ServiceEnding, "endsOn" | "stopDomain">,
  noted: Effect.Effect<Pick<typeof cancelRequests.$inferSelect, "id"> | undefined, E>,
  mail: "CancellationReceived" | "ServiceEnding" | null,
) {
  const { today } = yield* Office;
  const { nextDue } = service;
  const { id: requestId } = yield* Services.following(
    service,
    Effect.gen(function* () {
      const made = yield* known(noted);
      if (Predicate.isNull(nextDue) || endsOn <= CalendarDate.max(nextDue, today)) {
        yield* Effect.forEach([service, ...(yield* Services.addonsOf(service.id))], Services.unbill, { discard: true });
      }
      return made;
    }),
  );
  if (stopDomain) {
    const domain = yield* Services.registrationOf(service);
    if (domain?.autoRenew) yield* Domains.setAutoRenew(domain.id, false);
  }
  if (endsOn <= today) yield* provision(service.id, "terminateRequested");
  if (mail !== null) yield* mailCustomer(service.customerId, { _tag: mail, requestId });
  return yield* auditAccount({ _tag: "CancellationRequested", ...(yield* Services.reference(service)), endsOn });
});

/** Asks for the end of a service, now or when the time that is paid for ends, as its customer does. */
export const request = Effect.fn("Endings.request")(function* (
  id: ServiceId,
  { kind, reason, stopDomain }: Cancellation,
) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { settings, today } = yield* Office;
  if (actor._tag === "User" && !settings.cancellation) return yield* Ledger.refuse("cancellation_not_offered");
  const service = yield* liveOf(id);
  const endsOn = kind === "immediate" ? today : CalendarDate.max(service.nextDue ?? today, today);
  if (actor._tag === "User") yield* mailStaff({ _tag: "StaffCancellation", serviceId: id });
  return yield* end(
    service,
    { endsOn, stopDomain },
    first(writer.insert(cancelRequests).values({ serviceId: id, endsOn, reason }).returning({ id: cancelRequests.id })),
    "CancellationReceived",
  );
});

/** Has a service end on a day because staff want that, or on another one than was asked for before. */
export const decide = Effect.fn("Endings.decide")(function* (
  id: ServiceId,
  { cause, endsOn, isMailed, isRefunded, reason, stopDomain }: ServiceEnding,
) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  if (endsOn < today) return yield* Ledger.refuse("end_too_early");
  const service = yield* liveOf(id);
  const values = { cause, endsOn, isMailed, isRefunded, reason };
  // Of what ends at once they hear when it has, unless they have asked for it.
  const news = cause === "wish" ? "CancellationReceived" : endsOn > today ? "ServiceEnding" : null;
  return yield* end(
    service,
    { endsOn, stopDomain },
    first(
      writer
        .insert(cancelRequests)
        .values({ serviceId: id, ...values })
        .onConflictDoUpdate({
          target: cancelRequests.serviceId,
          targetWhere: sql`not ${cancelRequests.done}`,
          set: values,
        })
        .returning({ id: cancelRequests.id }),
    ),
    isMailed ? news : null,
  );
});

/** Lets a service go on that was to end. Customers take back what they have asked for, and staff anything. */
export const dismiss = Effect.fn("Endings.dismiss")(function* (id: ServiceId) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { settings } = yield* Office;
  if (actor._tag === "User" && !settings.cancellation) return yield* Ledger.refuse("cancellation_not_offered");
  const service = yield* Services.serviceOf(id);
  const { cause } = yield* asked(openOf(id));
  if (actor._tag === "User" && cause !== "wish") return yield* Ledger.refuse("end_decided");
  yield* Services.following(
    service,
    writer.delete(cancelRequests).where(and(eq(cancelRequests.serviceId, id), eq(cancelRequests.done, false))),
  );
  return yield* auditAccount({ _tag: "CancellationDismissed", ...(yield* Services.reference(service)) });
});

/**
 * What was paid for the time of a service from a day on, as parts of the lines that were paid. It is never more than that
 * time costs now: after a change to something cheaper, the rest was settled with that.
 */
const unusedOf = Effect.fnUntraced(function* (service: Services.Service, day: CalendarDate.CalendarDate) {
  const { anchorDay, cycle, custom, nextDue, recurringAmount } = service;
  if (!Cycle.isRecurring(cycle) || Predicate.isNull(nextDue)) return [];
  const { customer } = yield* Account;
  const { terms } = yield* Pricing.buyerOf(customer);
  const product = (yield* Services.productOf(service)) ?? null;
  const price = due(recurringAmount, terms, itemTaxable({ custom, product }));
  const lines = yield* Services.unusedLines(service.id, day);
  const paid = Amount.sumAll(Array.map(lines, Struct.get("amount")));
  const worth = Amount.min(paid, Proration.remaining(price, cycle, nextDue, anchorDay, day));
  if (worth <= 0) return [];
  return pipe(
    Array.map(lines, (line) => ({ ...line, amount: Amount.scale(line.amount, worth, paid) })),
    Array.filter(({ amount }) => amount !== 0),
  );
});

/** The same for a service with its add-ons, by the invoices with which it was paid. */
const unused = Effect.fnUntraced(function* (service: Services.Service, day: CalendarDate.CalendarDate) {
  const { read } = yield* Database;
  const parts = yield* Effect.forEach([service, ...(yield* Services.addonsOf(service.id))], (each) =>
    unusedOf(each, day),
  );
  const lines = Array.flatten(parts);
  const invoices = yield* read.query.invoices.findMany({
    where: { id: { in: Array.map(lines, Struct.get("invoiceId")) } },
    with: Ledger.withLines,
    orderBy: { id: "asc" },
  });
  return Array.map(invoices, (invoice) => ({
    invoice,
    taken: Array.flatMap(Corrections.billedOf(invoice), (item) =>
      pipe(
        Array.filter(lines, ({ id }) => id === item.id),
        Array.map(({ amount }) => ({ item, amount })),
      ),
    ),
  }));
});

/** What it would come to, with its taxes, if a service ended on some days: the last one paid for, today, or any other. */
export const quotes = Effect.fn("Endings.quotes")(function* (id: ServiceId, on: CalendarDate.CalendarDate | null) {
  const { today } = yield* Office;
  const service = yield* liveOf(id);
  const quote = Effect.fnUntraced(function* (endsOn: CalendarDate.CalendarDate) {
    const credits = Array.map(yield* unused(service, endsOn), ({ invoice, taken }) =>
      Corrections.worthOf(invoice, taken),
    );
    return {
      endsOn,
      refund: yield* accountMoney(Amount.sumAll(Array.map(credits, Struct.get("total")))),
    } satisfies EndingQuote;
  });
  const { nextDue } = service;
  return {
    due: Predicate.isNotNull(nextDue) && nextDue > today ? yield* quote(nextDue) : null,
    today: yield* quote(today),
    chosen: Predicate.isNotNull(on) && on >= today ? yield* quote(on) : null,
  } satisfies EndingQuotes;
});

/** Has what was paid for the time after today become credit, with a credit note for each invoice. */
export const refund = Effect.fn("Endings.refund")(function* (
  service: Services.Service,
  { isMailed }: Pick<ServiceEnding, "isMailed">,
) {
  const { today } = yield* Office;
  const { messages } = yield* accountWording;
  yield* Effect.forEach(
    yield* unused(service, today),
    Effect.fnUntraced(function* ({ invoice, taken }) {
      const correctionId = yield* Corrections.credit(invoice, taken, messages.invoice.serviceEnds, "withdrawn");
      yield* Ledger.settle(yield* Ledger.again(invoice), "InvoiceReduced");
      if (isMailed) yield* Invoices.announce("CreditNoteIssued", correctionId);
    }),
    { discard: true },
  );
});

/** What was asked for and has not come yet, the newest first. */
export const list = Effect.fn("Endings.list")(function* ({ before }: CancelRequestFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.cancelRequests.findMany({
    where: { id: after(before), done: false },
    columns: { id: true, cause: true, endsOn: true, reason: true, createdAt: true },
    with: { service: { ...ofService, with: { ...ofService.with, customer: ofName } } },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ service: { customer, ...service }, ...entry }): CancelRequestEntry => ({
      ...entry,
      service: serviceName(service),
      customer,
    })),
  );
});
