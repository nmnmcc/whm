/** The records of services: what paying, cancelling and editing them changes. The panels are spoken to by jobs. */
import { and, eq, getColumns, or } from "drizzle-orm";
import { Array, Effect, Option, Predicate, Result, Struct, Schema } from "effect";

import { ServiceAction } from "#domain/Activity";
import * as CalendarDate from "#domain/CalendarDate";
import type { Choices } from "#domain/Choice";
import type { Answers, FieldKey } from "#domain/CustomFields";
import * as Cycle from "#domain/Cycle";
import type { CustomerId, ServiceId } from "#domain/Ids";
import type { UsageLimit } from "#domain/Metering";
import { MachineAction } from "#domain/Modules";
import { pageOf, size } from "#domain/Page";
import {
  Billing,
  type Cancellation,
  type CancelRequestEntry,
  type CancelRequestFilter,
  Item,
  type ServiceEdit,
  type ServiceEntry,
  type ServiceFilter,
  type ServicePlaces,
  type ServiceView,
  type StaffServiceEntry,
  type StaffServiceFilter,
  type StaffServiceView,
  type Usage,
} from "#domain/Services";
import type { Taxation } from "#domain/TaxRules";
import {
  isBilledService,
  isLiveService,
  isRunningService,
  LiveDomainStatus,
  LiveServiceStatus,
  OpenServiceStatus,
  RunningServiceStatus,
  type ServiceStatus,
} from "#domain/Vocabulary";

import { Actor } from "./Actor.ts";
import * as CustomFields from "./CustomFields.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching, searchable } from "./database/Search.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer, mailStaff, provision } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Metering from "./Metering.ts";
import * as Newcomers from "./Newcomers.ts";
import {
  Account,
  accountMoney,
  accountWording,
  asked,
  auditAccount,
  first,
  known,
  Office,
  officeWording,
  withAccount,
} from "./Operation.ts";
import { panelOf } from "./plugins/Registry.ts";
import {
  itemName,
  itemTaxable,
  ofInvoice,
  ofName,
  ofOrder,
  ofPayer,
  ofProduct,
  ofService,
  payerFrom,
  serviceName,
} from "./Reference.ts";
import { Vault } from "./security/Vault.ts";
import * as Stock from "./Stock.ts";
import * as Taxes from "./Taxes.ts";
import { termsOf } from "./Terms.ts";

export type Service = typeof tables.services.$inferSelect;

const find = (id: ServiceId) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { customer } = yield* Account;
    return yield* read.query.services.findFirst({ where: { id, customerId: customer.id } });
  });

/** A service of the account. */
export const serviceOf = (id: ServiceId) => asked(find(id));

/** A service of the account that another record refers to. */
export const serviceFrom = (id: ServiceId) => known(find(id));

/** A service and whose it is, for whoever knows only its ID. */
export const subjectOf = Effect.fn("Services.subjectOf")((id: ServiceId) =>
  Database.use(({ read }) =>
    asked(read.query.services.findFirst({ where: { id }, columns: { id: true, customerId: true } })),
  ),
);

/** Runs an effect on the locked account of the customer whose service it is. */
export const withOwnerOf =
  (id: ServiceId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(subjectOf(id), ({ customerId }) => withAccount(customerId)(effect));

/** A service as the log refers to it: by its domain, or else by its product. */
export const reference = Effect.fn("Services.reference")(function* (service: Service) {
  const { custom, domain, id: serviceId, parentId } = service;
  // An add-on has the domain of its service, which would say nothing about it.
  if (Predicate.isNotNull(domain) && Predicate.isNull(parentId)) return { serviceId, service: domain };
  const { translate } = yield* officeWording;
  return { serviceId, service: translate(itemName({ custom, product: (yield* productOf(service)) ?? null })) };
});

/** The product that a service is, if it is one. */
export const productOf = Effect.fn("Services.productOf")(function* ({ productId }: Pick<Service, "productId">) {
  const { read } = yield* Database;
  return Predicate.isNull(productId)
    ? undefined
    : yield* known(read.query.products.findFirst({ where: { id: productId } }));
});

/** The add-ons of a service that have not ended. */
export const addonsOf = Effect.fn("Services.addonsOf")(function* (id: ServiceId) {
  const { read } = yield* Database;
  return yield* read.query.services.findMany({
    where: { parentId: id, status: { in: [...OpenServiceStatus.literals] } },
    orderBy: { id: "asc" },
  });
});

/** The day on which a service ends by itself, if there is one. An add-on does not outlive its service. */
export const lastDayOf = Effect.fnUntraced(function* ({ endsOn, parentId }: Pick<Service, "endsOn" | "parentId">) {
  const parent = Predicate.isNull(parentId) ? null : yield* serviceFrom(parentId);
  const days = Array.filter([endsOn, parent?.endsOn ?? null], Predicate.isNotNull);
  return Array.isReadonlyArrayNonEmpty(days) ? Array.reduce(days, days[0], CalendarDate.min) : null;
});

/** Whether a service is suspended for a debt, and not for what staff decided. */
export const isSuspendedOverdue = ({ status, suspension }: Pick<Service, "status" | "suspension">): boolean =>
  status === "suspended" && suspension?._tag === "Overdue";

const states: Readonly<Record<ServiceAction, ReadonlyArray<ServiceStatus>>> = {
  create: ["pending"],
  suspend: LiveServiceStatus.literals,
  unsuspend: ["suspended"],
  terminate: [...OpenServiceStatus.literals, "cancelled", "fraud"],
  change: LiveServiceStatus.literals,
  password: RunningServiceStatus.literals,
  login: RunningServiceStatus.literals,
  start: RunningServiceStatus.literals,
  shutdown: RunningServiceStatus.literals,
  reboot: RunningServiceStatus.literals,
  reinstall: RunningServiceStatus.literals,
};

/** Whether an action makes sense for a service as it is now. */
export const isPossible = (action: ServiceAction, { status }: Pick<Service, "status">): boolean =>
  Array.contains(states[action], status);

const isOfState = Schema.is(ServiceAction.pick(["create", "suspend", "unsuspend", "terminate"]));
const isMachineAction = Schema.is(MachineAction);

export type Values = Partial<typeof tables.services.$inferInsert>;

export const update = Effect.fnUntraced(function* (id: ServiceId, values: Values) {
  const writer = yield* Writer;
  const { services } = tables;
  const isMetered = "productId" in values || "quantity" in values || "status" in values;
  const before = isMetered ? yield* known(first(writer.select().from(services).where(eq(services.id, id)))) : undefined;
  yield* writer.update(services).set(values).where(eq(services.id, id));
  if (values.productId !== undefined) yield* CustomFields.moveTo(id, values.productId);
  if (before !== undefined) yield* Metering.follow(id, before);
});

type Dates = Pick<Service, "completesOn" | "endsOn" | "nextDue">;

/** Whether nothing more is to be paid for a service, which goes on running. */
const isPaidInFull = ({ completesOn, nextDue }: Pick<Dates, "completesOn" | "nextDue">): boolean =>
  Predicate.isNotNull(completesOn) && Predicate.isNotNull(nextDue) && nextDue >= completesOn;

/** The state of a service that runs. */
export const runningStatus = (service: Pick<Dates, "completesOn" | "nextDue">) =>
  isPaidInFull(service) ? ("completed" as const) : ("active" as const);

/**
 * Lifts the suspension of a service, and of the one that it is an add-on for,
 * if they were suspended for a debt. Whether they owe nothing any more is
 * looked at when the panel is asked.
 */
const release = Effect.fnUntraced(function* (service: Service) {
  const { settings } = yield* Office;
  if (!settings.unsuspendWhenPaid) return;
  const parents = Predicate.isNull(service.parentId) ? [] : [yield* serviceFrom(service.parentId)];
  yield* Effect.forEach(
    Array.filter([service, ...parents], isSuspendedOverdue),
    ({ id }) => provision(id, "unsuspendPaid"),
    { discard: true },
  );
});

/** Has services run again that were suspended for lines alone which nobody has to pay any more. */
export const relieve = Effect.fn("Services.relieve")(function* (lines: ReadonlyArray<Invoices.Item>) {
  const { read } = yield* Database;
  const named = <A>(of: (line: Invoices.Item) => A | null) =>
    Array.filterMap(lines, (line) => Result.fromNullishOr(of(line), () => undefined));
  const found = yield* read.query.services.findMany({
    where: {
      OR: [
        { id: { in: named(({ serviceId }) => serviceId) } },
        { upgrades: { id: { in: named(({ upgradeId }) => upgradeId) } } },
        { meters: { id: { in: named(({ meterId }) => meterId) } } },
      ],
    },
  });
  yield* Effect.forEach(found, release, { discard: true });
});

/** Gives a service the time that is paid for. Answers whether that reaches until today, which it does if it has no time. */
const giveTime = Effect.fnUntraced(function* ({ anchorDay, completesOn, id, nextDue, nextInvoice, status }: Service) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  if (Predicate.isNull(nextDue) || Predicate.isNull(nextInvoice)) return true;
  const lines = yield* read.query.invoiceItems.findMany({
    where: { serviceId: id, kind: "service", ...Invoices.settled },
  });
  const days = Invoices.advance({ nextDue, nextInvoice }, lines);
  const isCompleted = isPaidInFull({ completesOn, nextDue: days.nextDue });
  yield* update(id, {
    ...days,
    anchorDay: Cycle.anchorFrom(days.nextDue, anchorDay),
    ...(isCompleted && status === "active" ? { status: "completed" } : {}),
  });
  return isCompleted || !CalendarDate.isBefore(days.nextDue, today);
});

/** Gives a service the time that is paid for, and sets it up or lifts its suspension if that waited for the money. */
export const paid = Effect.fn("Services.paid")(function* (id: ServiceId) {
  const service = yield* serviceFrom(id);
  if (yield* giveTime(service)) yield* release(service);
  const product = yield* productOf(service);
  if (
    service.status === "pending" &&
    product?.setup === "payment" &&
    !(yield* Newcomers.awaitsStaff(service.orderId))
  ) {
    yield* provision(id, "create");
  }
});

/**
 * The unpaid lines about a service: its own, those of its upgrades, with whether these were made already, and those of
 * what it has used.
 */
export const unpaidLines = Effect.fn("Services.unpaidLines")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const { invoiceItems: items, invoices, meters, upgrades } = tables;
  return yield* read
    .select({ ...getColumns(items), dueOn: invoices.dueOn, hold: invoices.hold, applied: upgrades.applied })
    .from(items)
    .innerJoin(invoices, eq(invoices.id, items.invoiceId))
    .leftJoin(upgrades, eq(upgrades.id, items.upgradeId))
    .leftJoin(meters, eq(meters.id, items.meterId))
    .where(
      and(
        eq(invoices.status, "unpaid"),
        eq(items.standing, "billed"),
        or(eq(items.serviceId, id), eq(upgrades.serviceId, id), eq(meters.serviceId, id)),
      ),
    );
});
type Unpaid = Effect.Success<ReturnType<typeof unpaidLines>>[number];

/** Whether a line is for a change that the service has already. */
export const isMade = ({ applied }: Pick<Unpaid, "applied">): boolean => applied === true;

/**
 * Since when a line of an unpaid invoice is late, if the service has what it is
 * for. The time of a service is late since the day up to which that is paid.
 * What has no time to come, such as a service that is paid for once, a change
 * that was made or what was used, is late when its invoice is.
 */
export const lateSince = (
  { nextDue }: Pick<Service, "nextDue">,
  { applied, dueOn, kind }: Pick<Unpaid, "applied" | "dueOn" | "kind">,
): CalendarDate.CalendarDate | null =>
  kind === "service" ? (nextDue ?? dueOn) : kind === "usage" || isMade({ applied }) ? dueOn : null;

/**
 * The day on which the daily work suspends the first service of an unpaid
 * invoice if nobody pays until then. There is none if all of them go on.
 */
export const suspensionFor = Effect.fn("Services.suspensionFor")(function* ({
  customerId,
  dueOn,
  id,
}: Pick<typeof tables.invoices.$inferSelect, "customerId" | "dueOn" | "id">) {
  const { read } = yield* Database;
  const {
    settings: { suspendAfter },
    today,
  } = yield* Office;
  const customer = yield* known(read.query.customers.findFirst({ where: { id: customerId } }));
  if (Predicate.isNull(suspendAfter) || (yield* termsOf(customer)).overdueExempt) return null;
  const lines = yield* read.query.invoiceItems.findMany({
    where: { invoiceId: id, standing: "billed" },
    with: { service: true, upgrade: { with: { service: true } }, meter: { with: { service: true } } },
  });
  const days = Array.flatMap(lines, ({ kind, meter, service: own, upgrade }) => {
    const service = own ?? upgrade?.service ?? meter?.service;
    if (service?.status !== "active" || service.overdueExempt) return [];
    const { spareUntil } = service;
    const since = lateSince(service, { applied: upgrade?.applied ?? null, dueOn, kind });
    if (Predicate.isNull(since)) return [];
    // On the day itself nobody is late yet, and on the last day that a service is spared it still runs.
    const late = CalendarDate.addDays(since, Math.max(1, suspendAfter));
    return [Predicate.isNull(spareUntil) ? late : CalendarDate.max(late, CalendarDate.addDays(spareUntil, 1))];
  });
  return Array.isReadonlyArrayNonEmpty(days)
    ? CalendarDate.max(today, Array.reduce(days, days[0], CalendarDate.min))
    : null;
});

/** Takes back the time that lines were to pay for. What is paid for once has none, and is owed for with its invoice. */
export const retract = Effect.fn("Services.retract")(function* (id: ServiceId, lines: ReadonlyArray<Invoices.Item>) {
  const { completesOn, nextDue, status } = yield* serviceFrom(id);
  if (Predicate.isNull(nextDue)) return;
  const dates = { completesOn, nextDue: Invoices.resumeAt(nextDue, lines) };
  yield* update(id, { ...dates, ...(isRunningService(status) ? { status: runningStatus(dates) } : {}) });
});

/** Has a service billed again from the first day of the lines that were withdrawn. */
export const rebill = ({ id, nextInvoice }: Pick<Service, "id" | "nextInvoice">, lines: ReadonlyArray<Invoices.Item>) =>
  Predicate.isNull(nextInvoice) ? Effect.void : update(id, { nextInvoice: Invoices.resumeAt(nextInvoice, lines) });

/**
 * Takes what is unpaid for a service off its invoices. Should it be billed again, that resumes where it stopped. What
 * it has used is owed for in any case.
 */
export const unbill = Effect.fn("Services.unbill")(function* (service: Service) {
  const { messages } = yield* accountWording;
  const lines = Array.filter(yield* unpaidLines(service.id), ({ kind }) => kind !== "usage");
  yield* Invoices.unbill(lines, messages.invoice.serviceEnds);
  yield* rebill(
    service,
    Array.filter(lines, ({ kind }) => kind === "service"),
  );
});

/** Refuses a change of a service that is not running, about to end or not paid for. */
export const requireChangeable = Effect.fn("Services.requireChangeable")(function* (service: Service) {
  const { read } = yield* Database;
  if (!isRunningService(service.status)) return yield* refuse("service_not_active");
  const ids = [service.id, ...(Predicate.isNull(service.parentId) ? [] : [service.parentId])];
  const request = yield* read.query.cancelRequests.findFirst({ where: { serviceId: { in: ids }, done: false } });
  if (request !== undefined) return yield* refuse("cancel_requests_one_open");
  const unpaid = yield* unpaidLines(service.id);
  return Array.some(unpaid, (line) => line.kind === "service" || isMade(line))
    ? yield* refuse("invoice_renewal_exists")
    : undefined;
});

/** The registration of the domain of a service, if its customer has that here too. */
const registrationOf = Effect.fnUntraced(function* ({ customerId, domain }: Pick<Service, "customerId" | "domain">) {
  if (Predicate.isNull(domain)) return undefined;
  const { read } = yield* Database;
  return yield* read.query.domains.findFirst({
    where: { customerId, name: domain, status: { in: [...LiveDomainStatus.literals] } },
    columns: { id: true, autoRenew: true },
  });
});

/**
 * Asks for the end of a service, now or when the time that is paid for ends.
 * Nothing more is billed for it, nor for its add-ons, which end with it.
 */
export const requestCancellation = Effect.fn("Services.requestCancellation")(function* (
  id: ServiceId,
  { kind, reason, stopDomain }: Cancellation,
) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { settings } = yield* Office;
  if (actor._tag === "User" && !settings.cancellation) return yield* refuse("cancellation_not_offered");
  const service = yield* serviceOf(id);
  if (!isLiveService(service.status)) return yield* refuse("service_not_active");
  const request = yield* known(
    first(
      writer
        .insert(tables.cancelRequests)
        .values({ serviceId: id, kind, reason })
        .returning({ id: tables.cancelRequests.id }),
    ),
  );
  yield* Effect.forEach([service, ...(yield* addonsOf(id))], unbill, { discard: true });
  if (stopDomain) {
    const domain = yield* registrationOf(service);
    if (domain?.autoRenew) yield* Domains.setAutoRenew(domain.id, false);
  }
  if (kind === "immediate") yield* provision(id, "terminateRequested");
  if (actor._tag === "User") yield* mailStaff({ _tag: "StaffCancellation", serviceId: id });
  yield* mailCustomer(service.customerId, { _tag: "CancellationReceived", requestId: request.id });
  return yield* auditAccount({ _tag: "CancellationRequested", ...(yield* reference(service)), kind });
});

/** Lets a service whose cancellation was requested go on. */
export const dismissCancellation = Effect.fn("Services.dismissCancellation")(function* (id: ServiceId) {
  const writer = yield* Writer;
  const service = yield* serviceOf(id);
  const { cancelRequests } = tables;
  yield* writer.delete(cancelRequests).where(and(eq(cancelRequests.serviceId, id), eq(cancelRequests.done, false)));
  yield* auditAccount({ _tag: "CancellationDismissed", ...(yield* reference(service)) });
});

/** Decides what the use of a service may cost in a month. */
export const limitUsage = Effect.fn("Services.limitUsage")(function* (id: ServiceId, usageLimit: UsageLimit | null) {
  const service = yield* serviceOf(id);
  yield* Metering.setLimit(id, usageLimit);
  const limit = Predicate.isNull(usageLimit) ? null : yield* accountMoney(usageLimit.amount);
  yield* auditAccount({ _tag: "UsageLimitSet", ...(yield* reference(service)), limit });
});

/** Keeps what staff or another program say that a service uses. */
export const reportUsage = Effect.fn("Services.reportUsage")(function* (id: ServiceId, usage: Usage) {
  const service = yield* serviceOf(id);
  yield* Metering.report(id, usage);
  yield* auditAccount({ _tag: "UsageReported", ...(yield* reference(service)) });
});

/** How the record of a service says what it is. */
export const itemColumns = Item.match({
  Product: ({ productId }) => ({ productId, custom: null }),
  Custom: ({ custom }) => ({ productId: null, custom }),
});

/** How the record of a service says from which day on it is to be paid. */
export const dueOn = (day: CalendarDate.CalendarDate) => ({
  nextDue: day,
  nextInvoice: day,
  anchorDay: CalendarDate.dayOfMonth(day),
});

/** How the record of a service says how it is billed. */
export const billingColumns = Billing.match({
  Once: ({ cycle }) => ({ cycle, nextDue: null, nextInvoice: null, completesOn: null }),
  Recurring: ({ cycle, amount, nextDue, completesOn }) => ({
    cycle,
    recurringAmount: amount,
    completesOn,
    ...dueOn(nextDue),
  }),
});

/**
 * Takes off what is billed and not paid for the time after a service has ended
 * or is paid in full. A period that ends in between is billed again up to
 * there. What was ordered costs what it did when it was ordered.
 */
const withdrawSurplus = Effect.fnUntraced(function* (service: Service) {
  const { completesOn, registeredOn } = service;
  const endsOn = yield* lastDayOf(service);
  const surplus = Array.filter(
    yield* unpaidLines(service.id),
    ({ kind, periodEnd, periodStart }) =>
      kind === "service" &&
      Predicate.isNotNull(periodStart) &&
      Predicate.isNotNull(periodEnd) &&
      periodStart > registeredOn &&
      ((Predicate.isNotNull(endsOn) && periodEnd > endsOn) ||
        (Predicate.isNotNull(completesOn) && periodStart >= completesOn)),
  );
  const { messages } = yield* accountWording;
  yield* Invoices.unbill(surplus, messages.invoice.serviceEnds);
  yield* rebill(service, surplus);
});

/** Makes the dates of a service that staff have edited agree with each other and with its state. */
export const reconcile = Effect.fn("Services.reconcile")(function* (
  old: Pick<Service, "id" | "status">,
  oldLastDay: CalendarDate.CalendarDate | null,
) {
  const { id } = old;
  const service = yield* serviceFrom(id);
  const { anchorDay, nextDue, nextInvoice } = service;
  const isDeclared = service.status === "completed" && old.status !== "completed";
  const completesOn = isDeclared && !isPaidInFull(service) ? nextDue : service.completesOn;
  // Where a period was cut short, the periods begin anew from that day if the service goes on.
  const isCut =
    Predicate.isNotNull(nextInvoice) &&
    nextInvoice === oldLastDay &&
    nextInvoice !== (yield* lastDayOf(service)) &&
    CalendarDate.addMonths(nextInvoice, 0, anchorDay) !== nextInvoice;
  yield* update(id, {
    completesOn,
    ...(isRunningService(service.status) ? { status: runningStatus({ completesOn, nextDue }) } : {}),
    ...(isCut ? { anchorDay: CalendarDate.dayOfMonth(nextInvoice) } : {}),
  });
  yield* withdrawSurplus(yield* serviceFrom(id));
});

/** Changes the record of a service because staff want that, and nothing at its panel. Its dates and those of its add-ons follow. */
export const revise = Effect.fn("Services.revise")(function* (service: Service, values: Values) {
  const { id } = service;
  const dated = yield* Effect.forEach([service, ...(yield* addonsOf(id))], (each) =>
    Effect.map(lastDayOf(each), (lastDay) => [each, lastDay] as const),
  );
  yield* update(id, values);
  yield* Effect.forEach(dated, ([each, lastDay]) => reconcile(each, lastDay), { discard: true });
  yield* auditAccount({ _tag: "ServiceEdited", ...(yield* reference(service)) });
});

export const edit = Effect.fn("Services.edit")(function* (
  id: ServiceId,
  { password, billing, item, ...values }: ServiceEdit,
) {
  const vault = yield* Vault;
  yield* revise(yield* serviceOf(id), {
    ...values,
    ...itemColumns(item),
    ...(password === undefined ? {} : { password: yield* vault.seal("service", password) }),
    ...(billing === undefined ? {} : billingColumns(billing)),
  });
  // An add-on has the domain of its service.
  yield* Writer.use((writer) =>
    writer.update(tables.services).set({ domain: values.domain }).where(eq(tables.services.parentId, id)),
  );
});

/** Fills in the custom fields of a service, as staff do. */
export const answer = Effect.fn("Services.answer")(function* (id: ServiceId, answers: Answers) {
  const service = yield* serviceOf(id);
  const whose = { _tag: "Service", serviceId: id, productId: service.productId } as const;
  const changed = yield* CustomFields.answer(whose, answers, "staff");
  if (Array.isReadonlyArrayNonEmpty(changed))
    yield* auditAccount({ _tag: "ServiceEdited", ...(yield* reference(service)) });
});

/** A password that was filled in for a custom field of a service, for staff who need it. */
export const answeredPassword = Effect.fn("Services.answeredPassword")(function* (id: ServiceId, key: FieldKey) {
  const service = yield* serviceOf(id);
  const { customerId, productId } = service;
  const referred = yield* reference(service);
  return yield* CustomFields.password(
    { _tag: "Service", serviceId: id, productId },
    key,
    (field) => ({ _tag: "ServiceFieldPasswordShown", ...referred, field }),
    customerId,
  );
});

/** Has the add-ons of a service ended that has ended itself. */
export const endAddons = Effect.fn("Services.endAddons")(function* ({ id }: Pick<Service, "id">) {
  yield* Effect.forEach(yield* addonsOf(id), (addon) => provision(addon.id, "terminateWithParent"), { discard: true });
});

/** Ends the records of a service that does not exist any more, and has its add-ons ended too. */
export const ended = Effect.fn("Services.ended")(function* (service: Service) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const { cancelRequests } = tables;
  yield* unbill(service);
  const closed = yield* writer
    .update(cancelRequests)
    .set({ done: true })
    .where(and(eq(cancelRequests.serviceId, service.id), eq(cancelRequests.done, false)))
    .returning({ id: cancelRequests.id });
  const status = closed.length > 0 || service.status === "pending" ? "cancelled" : "terminated";
  // What never ran has no day on which it stopped.
  yield* update(service.id, { status, terminatedOn: service.status === "pending" ? null : today });
  yield* release(service);
  if (service.status === "pending") yield* Stock.giveBack([service]);
  yield* endAddons(service);
});

/** Deletes the record of a service that has ended, with its add-ons. The database keeps what it needs for its books. */
export const remove = Effect.fn("Services.remove")(function* (id: ServiceId) {
  const writer = yield* Writer;
  const { service } = yield* reference(yield* serviceOf(id));
  yield* writer.delete(tables.services).where(eq(tables.services.id, id));
  yield* auditAccount({ _tag: "RecordDeleted", record: "service", name: service });
});

/** The password of a service at its panel, for staff who help with it. The log keeps that it was shown. */
export const password = Effect.fn("Services.password")(function* (id: ServiceId) {
  const vault = yield* Vault;
  const service = yield* serviceOf(id);
  const sealed = yield* asked(Effect.succeed(service.password ?? undefined));
  yield* auditAccount({ _tag: "ServicePasswordShown", ...(yield* reference(service)) });
  return yield* vault.open("service", sealed);
});

/** What the lists tell of a service. */
const ofEntry = {
  columns: {
    ...ofService.columns,
    parentId: true,
    status: true,
    quantity: true,
    cycle: true,
    recurringAmount: true,
    nextDue: true,
    completesOn: true,
    endsOn: true,
  },
  with: { product: { columns: { ...ofProduct.columns, taxable: true } } },
} as const;

type Listed = Pick<Service, keyof typeof ofEntry.columns> &
  Parameters<typeof serviceName>[0] &
  Parameters<typeof itemTaxable>[0];

/** The first day that is not paid for, if it will ever be due. */
const nextPayment = (service: Dates & Pick<Service, "status">) => {
  const { endsOn, nextDue, status } = service;
  const isOver = Predicate.isNotNull(nextDue) && Predicate.isNotNull(endsOn) && nextDue >= endsOn;
  return isBilledService(status) && !isPaidInFull(service) && !isOver ? nextDue : null;
};

const entryOf = (service: Listed, { due }: Pick<ReturnType<typeof payerFrom>, "due">): ServiceEntry => ({
  ...Struct.pick(service, ["parentId", "status", "quantity", "cycle"]),
  ...serviceName(service),
  recurring: due(service.recurringAmount, itemTaxable(service)),
  nextDue: nextPayment(service),
});

const select = Effect.fnUntraced(function* (
  filter: StaffServiceFilter,
  where: { readonly parentId?: { readonly isNull: true } } = {},
) {
  const { read } = yield* Database;
  const { before, customerId, orderId, productId, search, serverId, status } = filter;
  return yield* read.query.services.findMany({
    where: {
      ...where,
      id: after(before),
      customerId: given(customerId),
      orderId: given(orderId),
      productId: given(productId),
      serverId: given(serverId),
      status: given(status),
      RAW: (service) => given(matching(search, searchable.service(service))),
    },
    columns: { ...ofEntry.columns, username: true, gateway: true, spareUntil: true },
    with: { ...ofEntry.with, customer: ofPayer },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});

const staffEntryOf =
  (taxation: Taxation) =>
  ({
    customer: payer,
    gateway,
    spareUntil,
    username,
    ...service
  }: Effect.Success<ReturnType<typeof select>>[number]): StaffServiceEntry => {
    const { customer, ...paying } = payerFrom(payer, taxation);
    return { ...entryOf(service, paying), username, gateway, spareUntil, customer };
  };

/** The services that match, the newest first. */
export const staffList = Effect.fn("Services.staffList")(function* (filter: StaffServiceFilter) {
  return pageOf(Array.map(yield* select(filter), staffEntryOf(yield* Taxes.now)));
});

/** The services of the account, the newest first. Add-ons are shown with the service that they are for. */
export const list = Effect.fn("Services.list")(function* (filter: ServiceFilter) {
  const { customer } = yield* Account;
  const found = yield* select({ ...filter, customerId: customer.id }, { parentId: { isNull: true } });
  const entryIn = staffEntryOf(yield* Taxes.now);
  return pageOf(
    Array.map(found, (service) => Struct.omit(entryIn(service), ["customer", "gateway", "spareUntil", "username"])),
  );
});

/** What was chosen, in the words of the catalogue. */
const chosen = Effect.fnUntraced(function* (choices: Choices) {
  const { read } = yield* Database;
  const values = yield* read.query.optionValues.findMany({
    where: { id: { in: Array.map(choices, Struct.get("value")) } },
    columns: { id: true, name: true },
    with: { option: { columns: { name: true, kind: true } } },
  });
  return Array.getSomes(
    Array.map(choices, ({ value, quantity }) =>
      Option.map(
        Array.findFirst(values, ({ id }) => id === value),
        ({ name, option }) => ({ ...option, value: name, quantity }),
      ),
    ),
  );
});

/** What a service is, which its record says with one of two columns. */
const itemIn = ({ custom, productId }: Pick<Service, "custom" | "productId">): Item | undefined =>
  Predicate.isNotNull(productId)
    ? { _tag: "Product", productId }
    : Predicate.isNotNull(custom)
      ? { _tag: "Custom", custom }
      : undefined;

const billingIn = ({
  completesOn,
  cycle,
  nextDue,
  recurringAmount,
}: Pick<Service, "completesOn" | "cycle" | "nextDue" | "recurringAmount">): Billing | undefined =>
  !Cycle.isRecurring(cycle)
    ? { _tag: "Once", cycle }
    : Predicate.isNotNull(nextDue)
      ? { _tag: "Recurring", cycle, amount: recurringAmount, nextDue, completesOn }
      : undefined;

const details = Effect.fnUntraced(function* (id: ServiceId, customerId?: CustomerId) {
  const { read } = yield* Database;
  const service = yield* asked(
    read.query.services.findFirst({
      where: { id, customerId: given(customerId) },
      columns: { customerId: false, orderId: false, promotionId: false, moduleData: false },
      with: {
        product: { columns: { ...ofProduct.columns, module: true, quantities: true, taxable: true } },
        customer: ofPayer,
        order: ofOrder,
        server: { columns: { hostname: true, ip: true, nameservers: true } },
        promotion: { columns: { code: true } },
        parent: ofService,
        addons: { ...ofEntry, orderBy: { id: "asc" } },
        cancelRequests: { where: { done: false }, columns: { kind: true } },
      },
    }),
  );
  const { customer: payer, firstAmount, addons, cancelRequests, parent, ...rest } = service;
  const { customer, money, ...paying } = payerFrom(payer, yield* Taxes.now);
  const own: ServiceView = {
    ...entryOf(rest, paying),
    ...Struct.pick(rest, [
      "productId",
      "order",
      "registeredOn",
      "completesOn",
      "endsOn",
      "username",
      "ip",
      "server",
      "suspension",
      "choices",
    ]),
    fields: yield* CustomFields.filledFields({ _tag: "Service", serviceId: id, productId: rest.productId }, "customer"),
    options: yield* chosen(rest.choices),
    parent: Predicate.isNull(parent) ? null : serviceName(parent),
    quantities: rest.product?.quantities ?? "one",
    addons: Array.map(addons, (addon) => entryOf(addon, paying)),
    cancellation: cancelRequests[0]?.kind ?? null,
    registration: (yield* registrationOf({ customerId: customer.id, domain: rest.domain })) ?? null,
  };
  return { own, rest, customer, first: money(firstAmount), panel: rest.product?.module ?? null };
});

/** A service of the account as its customer sees it. */
export const view = Effect.fn("Services.view")(function* (id: ServiceId) {
  const { customer } = yield* Account;
  return (yield* details(id, customer.id)).own;
});

/** A service as staff see it. */
export const staffView = Effect.fn("Services.staffView")(function* (id: ServiceId) {
  const { own, rest, customer, first: firstPeriod, panel } = yield* details(id);
  const machine = Predicate.isNull(panel) ? [] : (yield* panelOf(panel)).nature.actions;
  const { read } = yield* Database;
  const move = yield* read.query.invoiceItems.findFirst({
    where: { serviceId: id, moves: true, ...Invoices.unpaid },
    columns: { periodEnd: true },
    with: { invoice: ofInvoice },
  });
  return {
    ...own,
    ...Struct.pick(rest, [
      "serverId",
      "terminatedOn",
      "overdueExempt",
      "spareUntil",
      "subscription",
      "gateway",
      "notes",
      "anchorDay",
    ]),
    move:
      move === undefined || Predicate.isNull(move.periodEnd) ? null : { day: move.periodEnd, invoice: move.invoice },
    customer,
    fields: yield* CustomFields.filledFields({ _tag: "Service", serviceId: id, productId: rest.productId }, "staff"),
    item: yield* known(Effect.succeed(itemIn(rest))),
    first: firstPeriod,
    billing: yield* known(Effect.succeed(billingIn(rest))),
    promotion: rest.promotion?.code ?? null,
    hasPassword: Predicate.isNotNull(rest.password),
    panel,
    // Without a panel there is only the state that can be changed. What a machine can do depends on its panel.
    actions: Array.filter(
      ServiceAction.literals,
      (action) =>
        isPossible(action, rest) &&
        (Predicate.isNull(panel) ? isOfState(action) : !isMachineAction(action) || Array.contains(machine, action)),
    ),
  } satisfies StaffServiceView;
});

/** The products and servers that staff can write into the record of a service. */
export const places = Effect.gen(function* () {
  const { read } = yield* Database;
  const module = true;
  return {
    products: yield* read.query.products.findMany({
      columns: { id: true, name: true, module },
      orderBy: { position: "asc", id: "asc" },
    }),
    servers: yield* read.query.servers.findMany({
      columns: { id: true, name: true, module },
      orderBy: { groupName: "asc", name: "asc", id: "asc" },
    }),
  } satisfies ServicePlaces;
}).pipe(Effect.withSpan("Services.places"));

/** The cancellations that wait for their day or for the panel, the newest first. */
export const cancelRequests = Effect.fn("Services.cancelRequests")(function* ({ before }: CancelRequestFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.cancelRequests.findMany({
    where: { id: after(before), done: false },
    columns: { id: true, kind: true, reason: true, createdAt: true },
    with: {
      service: {
        columns: { ...ofService.columns, nextDue: true },
        with: { ...ofService.with, customer: ofName },
      },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ service: { nextDue, customer, ...service }, ...request }): CancelRequestEntry => ({
      ...request,
      service: serviceName(service),
      customer,
      nextDue,
    })),
  );
});
