/** The records of services: what paying, cancelling and editing them changes. The panels are spoken to by jobs. */
import { and, eq, getColumns, gt, inArray, or, type SQL, sql } from "drizzle-orm";
import { Array, Effect, Function, Option, Predicate, Result, Schema, Struct } from "effect";

import { ServiceAction } from "#domain/Activity";
import type * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { Choices } from "#domain/Choice";
import type { Answers, FieldKey } from "#domain/CustomFields";
import * as Cycle from "#domain/Cycle";
import type { CustomerId, ServiceId } from "#domain/Ids";
import type { UsageLimit } from "#domain/Metering";
import { MachineAction } from "#domain/Modules";
import * as Proration from "#domain/Proration";
import {
  type Leniency,
  Billing,
  Item,
  type ServiceEdit,
  type ServiceEntry,
  type ServicePlaces,
  type ServiceView,
  type StaffServiceView,
  type Usage,
} from "#domain/Services";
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

import * as CustomFields from "./CustomFields.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { given } from "./database/Search.ts";
import * as Failures from "./Failures.ts";
import * as Invoices from "./Invoices.ts";
import { provision } from "./Jobs.ts";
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
import * as PanelChoices from "./PanelChoices.ts";
import { accountsAt } from "./PanelPackages.ts";
import * as PlannedChanges from "./PlannedChanges.ts";
import { plannedView, withPlanned } from "./PlannedPrices.ts";
import { panelOf } from "./plugins/Registry.ts";
import * as Reach from "./Reach.ts";
import {
  itemName,
  itemTaxable,
  ofInvoice,
  ofOrder,
  ofPayer,
  ofProduct,
  ofService,
  payerFrom,
  serviceName,
} from "./Reference.ts";
import { Vault } from "./security/Vault.ts";
import * as SshKeys from "./SshKeys.ts";
import * as Stock from "./Stock.ts";
import * as Taxes from "./Taxes.ts";

export type Service = typeof tables.services.$inferSelect;

const find = (id: ServiceId, among: (service: typeof tables.services) => SQL | undefined) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { customer } = yield* Account;
    return yield* read.query.services.findFirst({
      where: { id, customerId: customer.id, RAW: (service) => given(among(service)) },
    });
  });

/** A service of the account that whoever acts names, if they get to it. */
export const serviceOf = (id: ServiceId) => Effect.flatMap(Reach.ofServices, (isReached) => asked(find(id, isReached)));

/** A service of the account that another record refers to. */
export const serviceFrom = (id: ServiceId) => known(find(id, Function.constUndefined));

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

const earliest = (days: ReadonlyArray<CalendarDate.CalendarDate | null>) => {
  const set = Array.filter(days, Predicate.isNotNull);
  return Array.isReadonlyArrayNonEmpty(set) ? Array.reduce(set, set[0], CalendarDate.min) : null;
};

/** The day on which a service ends by itself. An add-on does not outlive its service. */
export const agreedEndOf = Effect.fnUntraced(function* ({ endsOn, parentId }: Pick<Service, "endsOn" | "parentId">) {
  return Predicate.isNull(parentId) ? endsOn : earliest([endsOn, (yield* serviceFrom(parentId)).endsOn]);
});

/** Until when a service ends so soon that its customer is reminded of it, or nothing if they never are. */
export const reminding = Effect.map(Office, ({ settings, today }) =>
  Predicate.isNull(settings.remindLastDay) ? null : CalendarDate.addDays(today, settings.remindLastDay),
);

/** The days of a service that lasts only so many of them. Who gets it for less than a reminder needs is told now, and not again. */
export const lasting = Effect.fnUntraced(function* (from: CalendarDate.CalendarDate, days: number | null) {
  if (Predicate.isNull(days)) return { endsOn: null };
  const endsOn = CalendarDate.addDays(from, days);
  const until = yield* reminding;
  return { endsOn, remindedOf: Predicate.isNotNull(until) && endsOn <= until ? endsOn : null };
});

/** The day on which a service ends, by itself or because that was asked for. */
export const lastDayOf = Effect.fnUntraced(function* (service: Pick<Service, "endsOn" | "id" | "parentId">) {
  const { read } = yield* Database;
  const { id, parentId } = service;
  const requests = yield* read.query.cancelRequests.findMany({
    where: { serviceId: { in: Predicate.isNull(parentId) ? [id] : [id, parentId] }, done: false },
    columns: { endsOn: true },
  });
  return earliest([yield* agreedEndOf(service), ...Array.map(requests, Struct.get("endsOn"))]);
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

/** What the record of a service says of its suspension once it is not suspended. */
export const notSuspended = {
  suspension: null,
  suspendedOn: null,
  suspensionRemark: "",
  resumesOn: null,
  billingPausedOn: null,
} satisfies Values;

/**
 * Moves all days of a service and its add-ons on by as long as its time stood still. An add-on and its service can both
 * stand still. What they share of that counts once, when the last of the two goes on.
 */
const resumeTime = Effect.fnUntraced(function* (service: Service, since: CalendarDate.CalendarDate) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const parent = Predicate.isNull(service.parentId) ? null : yield* serviceFrom(service.parentId);
  const postpone = ({ completesOn, id, nextDue, nextInvoice, registeredOn }: Service, until: typeof since | null) => {
    const days = CalendarDate.daysUntil(CalendarDate.max(since, registeredOn), CalendarDate.min(until ?? today, today));
    if (Predicate.isNull(nextDue) || days <= 0) return Effect.void;
    const due = CalendarDate.addDays(nextDue, days);
    const { cancelRequests } = tables;
    // What was to end with the time that is paid for still does.
    const isLast = and(
      eq(cancelRequests.serviceId, id),
      eq(cancelRequests.done, false),
      eq(cancelRequests.endsOn, nextDue),
    );
    return Effect.all([
      writer.update(cancelRequests).set({ endsOn: due }).where(isLast),
      PlannedChanges.delay(id, days),
      writer
        .update(tables.services)
        .set({
          nextDue: due,
          nextInvoice: nextInvoice === null ? null : CalendarDate.addDays(nextInvoice, days),
          completesOn: completesOn === null ? null : CalendarDate.addDays(completesOn, days),
          anchorDay: CalendarDate.dayOfMonth(due),
        })
        .where(eq(tables.services.id, id)),
    ]);
  };
  yield* postpone(service, parent?.billingPausedOn ?? null);
  yield* Effect.forEach(yield* addonsOf(service.id), (addon) => postpone(addon, addon.billingPausedOn), {
    discard: true,
  });
});

export const update = Effect.fnUntraced(function* (id: ServiceId, values: Values) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const { services } = tables;
  const isMetered = "productId" in values || "quantity" in values || "status" in values;
  const before = isMetered ? yield* known(first(writer.select().from(services).where(eq(services.id, id)))) : undefined;
  const ofState =
    values.status === undefined
      ? {}
      : values.status === "suspended"
        ? { suspendedOn: sql`coalesce(${services.suspendedOn}, ${today}::date)` }
        : notSuspended;
  // A package that was chosen in place of that of one product says nothing of another.
  const ofPlan = values.productId === undefined || values.productId === before?.productId ? {} : { packageName: null };
  const next = { ...ofPlan, ...values, ...ofState };
  // Its time goes on from where it stood still.
  const pausedOn = next.billingPausedOn === null ? (before?.billingPausedOn ?? null) : null;
  const goesOn = values.status === undefined || isLiveService(values.status);
  if (before !== undefined && pausedOn !== null && goesOn) yield* resumeTime(before, pausedOn);
  yield* writer.update(services).set(next).where(eq(services.id, id));
  // A link shows the password that it was sent for, and no later one.
  if ("password" in values) yield* writer.delete(tables.passwordLinks).where(eq(tables.passwordLinks.serviceId, id));
  if (values.productId !== undefined) yield* CustomFields.moveTo(id, values.productId);
  if (values.status !== undefined && values.status !== "pending") yield* Failures.settleSetup([id]);
  // No renewal comes any more that could bring another plan.
  if (!goesOn || values.nextInvoice === null) yield* PlannedChanges.giveUp(id);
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
  // What it becomes with a renewal is paid for as often as that says.
  const isCompleted = isPaidInFull({ completesOn, nextDue: days.nextDue }) && !(yield* PlannedChanges.isComing(id));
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
    (service.setup ?? product?.setup) === "payment" &&
    !(yield* Newcomers.awaitsStaff(service.orderId))
  ) {
    yield* provision(id, service.isWelcomed ? "create" : "createSilently");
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
    .select({ ...getColumns(items), dueOn: invoices.dueOn, hold: invoices.hold, appliedOn: upgrades.appliedOn })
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

/**
 * What was paid for the time of a service from a day on, by the lines that were paid for it or for changes of it: the part
 * of each that nobody has taken back and that is for these days.
 */
export const unusedLines = Effect.fn("Services.unusedLines")(function* (id: ServiceId, day: CalendarDate.CalendarDate) {
  const { read } = yield* Database;
  const { invoiceItems: items, invoices, upgrades } = tables;
  const isOf = [
    and(eq(items.serviceId, id), inArray(items.kind, ["service", "promo"])),
    inArray(items.upgradeId, read.select({ id: upgrades.id }).from(upgrades).where(eq(upgrades.serviceId, id))),
  ];
  const lines = yield* Effect.forEach(isOf, (condition) =>
    read
      .select({
        id: items.id,
        invoiceId: items.invoiceId,
        amount: sql<Amount.Amount>`${items.amount} - ${items.credited}`.mapWith(items.amount),
        start: items.periodStart,
        end: items.periodEnd,
      })
      .from(items)
      .innerJoin(invoices, eq(invoices.id, items.invoiceId))
      .where(and(eq(invoices.status, "paid"), eq(items.standing, "billed"), gt(items.periodEnd, day), condition)),
  );
  return Array.flatMap(Array.flatten(lines), ({ amount, end, start, ...line }) =>
    Predicate.isNull(start) || Predicate.isNull(end)
      ? []
      : [{ ...line, amount: Proration.since(amount, { start, end }, day) }],
  );
});

/** Whether a line is for a change that the service has already. */
export const isMade = ({ appliedOn }: Pick<Unpaid, "appliedOn">): boolean => Predicate.isNotNull(appliedOn);

/**
 * Since when a line of an unpaid invoice is late, if the service has what it is
 * for. The time of a service is late since the day up to which that is paid.
 * What has no time to come, such as a service that is paid for once, a change
 * that was made or what was used, is late when its invoice is.
 */
export const lateSince = (
  { nextDue }: Pick<Service, "nextDue">,
  { appliedOn, dueOn, kind }: Pick<Unpaid, "appliedOn" | "dueOn" | "kind">,
): CalendarDate.CalendarDate | null =>
  kind === "service" ? (nextDue ?? dueOn) : kind === "usage" || isMade({ appliedOn }) ? dueOn : null;

/** Takes back the time that lines were to pay for. What is paid for once has none, and is owed for with its invoice. */
export const retract = Effect.fn("Services.retract")(function* (id: ServiceId, lines: ReadonlyArray<Invoices.Item>) {
  const { completesOn, nextDue, status } = yield* serviceFrom(id);
  if (Predicate.isNull(nextDue)) return;
  const dates = { completesOn, nextDue: Invoices.resumeAt(nextDue, lines) };
  yield* update(id, { ...dates, ...(isRunningService(status) ? { status: runningStatus(dates) } : {}) });
});

/** Has a service billed again from the first day of the lines that were withdrawn. */
export const rebill = Effect.fnUntraced(function* (
  { id, nextInvoice }: Pick<Service, "id" | "nextInvoice">,
  lines: ReadonlyArray<Invoices.Item>,
) {
  if (Predicate.isNull(nextInvoice)) return;
  const day = Invoices.resumeAt(nextInvoice, lines);
  yield* update(id, { nextInvoice: day });
  yield* PlannedChanges.bring(id, day, day);
});

/** What nobody has to pay any more for a service that ends. What it has used is owed for in any case. */
export const waivedLines = Effect.fn("Services.waivedLines")(function* (id: ServiceId) {
  return Array.filter(yield* unpaidLines(id), ({ kind }) => kind !== "usage");
});

/**
 * Takes what is unpaid for each of some services off the invoices, all at once, so that none of them gets more than one
 * credit note. Should a service be billed again, that resumes where it stopped.
 */
const withdrawFor = Effect.fnUntraced(function* <E, R>(
  services: ReadonlyArray<Service>,
  linesOf: (service: Service) => Effect.Effect<ReadonlyArray<Invoices.Item>, E, R>,
  reason: string,
) {
  const unpaid = yield* Effect.forEach(services, (service) =>
    Effect.map(linesOf(service), (lines) => ({ service, lines })),
  );
  yield* Invoices.unbill(Array.flatMap(unpaid, Struct.get("lines")), reason);
  yield* Effect.forEach(
    unpaid,
    ({ lines, service }) =>
      rebill(
        service,
        Array.filter(lines, ({ kind }) => kind === "service"),
      ),
    { discard: true },
  );
});

/** Takes what is unpaid for services that end off their invoices. */
export const unbill = Effect.fn("Services.unbill")(function* (services: ReadonlyArray<Service>) {
  const { messages } = yield* accountWording;
  yield* withdrawFor(services, ({ id }) => waivedLines(id), messages.invoice.serviceEnds);
});

/** What nobody has paid for yet that was ordered: its first period, and what it costs to set up. */
export const isFirstPayment = (
  { kind, periodStart }: Invoices.Item,
  { registeredOn }: Pick<Service, "registeredOn">,
): boolean =>
  kind === "setup" || (kind === "service" && (Predicate.isNull(periodStart) || periodStart <= registeredOn));

/** Refuses to have the time of a service stand still of which nobody has paid for any. */
export const requirePaidOnce = Effect.fn("Services.requirePaidOnce")(function* (service: Service) {
  const owes = yield* Effect.forEach([service, ...(yield* addonsOf(service.id))], (each) =>
    Effect.map(
      unpaidLines(each.id),
      Array.some((line) => isFirstPayment(line, each)),
    ),
  );
  return Array.some(owes, (isOwed) => isOwed) ? yield* refuse("first_invoice_unpaid") : undefined;
});

/**
 * Takes what is unpaid for the time of a service and its add-ons off its invoices, as that stands still from now on. It
 * is billed again once the time goes on. What was used, and changes that were made, are owed for in any case.
 */
export const pause = Effect.fn("Services.pause")(function* (service: Service) {
  const { messages } = yield* accountWording;
  yield* withdrawFor(
    [service, ...(yield* addonsOf(service.id))],
    ({ id }) =>
      Effect.map(
        unpaidLines(id),
        Array.filter(({ serviceId }) => serviceId === id),
      ),
    messages.invoice.paused,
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
export const registrationOf = Effect.fnUntraced(function* ({
  customerId,
  domain,
}: Pick<Service, "customerId" | "domain">) {
  if (Predicate.isNull(domain)) return undefined;
  const { read } = yield* Database;
  return yield* read.query.domains.findFirst({
    where: { customerId, name: domain, status: { in: [...LiveDomainStatus.literals] } },
    columns: { id: true, autoRenew: true },
  });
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

/** Does what may move the last day of a service. Its other dates and those of its add-ons follow. */
export const following = Effect.fnUntraced(function* <A, E, R>(service: Service, change: Effect.Effect<A, E, R>) {
  const dated = yield* Effect.forEach([service, ...(yield* addonsOf(service.id))], (each) =>
    Effect.map(lastDayOf(each), (lastDay) => [each, lastDay] as const),
  );
  const changed = yield* change;
  yield* Effect.forEach(dated, ([each, lastDay]) => reconcile(each, lastDay), { discard: true });
  return changed;
});

/** Changes the record of a service because staff want that, and nothing at its panel. */
export const revise = Effect.fn("Services.revise")(function* (service: Service, values: Values) {
  const { id, nextInvoice } = service;
  yield* following(service, update(id, values));
  if (Predicate.isNotNull(nextInvoice) && Predicate.isNotNullish(values.nextInvoice)) {
    yield* PlannedChanges.bring(id, nextInvoice, values.nextInvoice);
  }
  const { domain } = values;
  if (domain !== undefined) {
    // An add-on has the domain of its service.
    yield* Writer.use((writer) =>
      writer.update(tables.services).set({ domain }).where(eq(tables.services.parentId, id)),
    );
  }
  yield* auditAccount({ _tag: "ServiceEdited", ...(yield* reference(service)) });
});

/** Decides what is done if nobody pays for a service. Its add-ons are on the same invoices, and are dealt with alike. */
export const spare = Effect.fn("Services.spare")(function* (id: ServiceId, leniency: Leniency) {
  yield* revise(yield* serviceOf(id), leniency);
  yield* Effect.forEach(yield* addonsOf(id), (addon) => update(addon.id, leniency), { discard: true });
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
  yield* unbill([service]);
  const closed = yield* (
    writer
      .update(cancelRequests)
      // It can have ended before the day that was asked for.
      .set({ done: true, endsOn: sql`least(${cancelRequests.endsOn}, ${today}::date)` })
      .where(and(eq(cancelRequests.serviceId, service.id), eq(cancelRequests.done, false)))
      .returning({ cause: cancelRequests.cause })
  );
  const isWished = Array.some(closed, ({ cause }) => cause === "wish");
  const status = isWished || service.status === "pending" ? "cancelled" : "terminated";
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

/** The password of a service at its panel. The log keeps that it was shown. */
export const password = Effect.fn("Services.password")(function* (id: ServiceId) {
  const vault = yield* Vault;
  const service = yield* serviceOf(id);
  const sealed = yield* asked(Effect.succeed(service.password ?? undefined));
  yield* auditAccount({ _tag: "ServicePasswordShown", ...(yield* reference(service)) });
  return yield* vault.open("service", sealed);
});

/** What the lists tell of a service. */
export const ofEntry = {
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
export const nextPayment = (service: Dates & Pick<Service, "status">) => {
  const { endsOn, nextDue, status } = service;
  const isOver = Predicate.isNotNull(nextDue) && Predicate.isNotNull(endsOn) && nextDue >= endsOn;
  return isBilledService(status) && !isPaidInFull(service) && !isOver ? nextDue : null;
};

export const entryOf = (service: Listed, { due }: Pick<ReturnType<typeof payerFrom>, "due">): ServiceEntry => ({
  ...Struct.pick(service, ["parentId", "status", "quantity", "cycle"]),
  ...serviceName(service),
  recurring: due(service.recurringAmount, itemTaxable(service)),
  nextDue: nextPayment(service),
});

/** Tells what was chosen in the words of the catalogue, which it asks once for all that it is to tell of. */
export const chosenAmong = Effect.fnUntraced(function* (all: ReadonlyArray<Choices>) {
  const { read } = yield* Database;
  const values = yield* read.query.optionValues.findMany({
    where: { id: { in: Array.dedupe(Array.map(Array.flatten(all), Struct.get("value"))) } },
    columns: { id: true, name: true },
    with: { option: { columns: { name: true, kind: true, unit: true } } },
  });
  return (choices: Choices) =>
    Array.getSomes(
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
        product: {
          columns: { ...ofProduct.columns, module: true, moduleSettings: true, quantities: true, taxable: true },
        },
        customer: ofPayer,
        order: ofOrder,
        server: { columns: { hostname: true, ip: true, nameservers: true, publicName: true } },
        promotion: { columns: { code: true } },
        ...withPlanned,
        upgrades: {
          columns: { cycle: true, quantity: true, recurringAmount: true, startsOn: true },
          where: PlannedChanges.isPlanned,
          with: { product: { columns: { ...ofProduct.columns, taxable: true } } },
        },
        parent: ofService,
        addons: { ...ofEntry, orderBy: { id: "asc" } },
        cancelRequests: {
          where: { done: false },
          columns: { cause: true, endsOn: true, isMailed: true, isRefunded: true, reason: true },
        },
      },
    }),
  );
  const { customer: payer, firstAmount, addons, cancelRequests, parent, upgrades, ...rest } = service;
  const { customer, money, ...paying } = payerFrom(payer, yield* Taxes.now);
  const [ending] = cancelRequests;
  const [change] = upgrades;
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
      "resumesOn",
      "billingPausedOn",
      "choices",
    ]),
    sshKey: Predicate.isNull(rest.sshKey) ? null : yield* SshKeys.named(rest.sshKey),
    fields: yield* CustomFields.filledFields({ _tag: "Service", serviceId: id, productId: rest.productId }, "customer"),
    options: (yield* chosenAmong([rest.choices]))(rest.choices),
    parent: Predicate.isNull(parent) ? null : serviceName(parent),
    quantities: rest.product?.quantities ?? "one",
    addons: Array.map(addons, (addon) => entryOf(addon, paying)),
    // What was planned for its price is about the plan that it has now.
    planned: change === undefined ? plannedView(rest.planned, (agreed) => paying.due(agreed, itemTaxable(rest))) : null,
    renewsAs:
      change === undefined || Predicate.isNull(change.startsOn)
        ? null
        : {
            ...Struct.pick(change, ["cycle", "quantity"]),
            product: Struct.pick(change.product, ["id", "name"]),
            recurring: paying.due(change.recurringAmount, change.product),
            from: change.startsOn,
            isBilled: PlannedChanges.isBilled(change, rest),
          },
    cancellation: ending?.endsOn ?? null,
    registration: (yield* registrationOf({ customerId: customer.id, domain: rest.domain })) ?? null,
  };
  return {
    own,
    rest,
    customer,
    ending: ending ?? null,
    first: money(firstAmount),
    panel: rest.product?.module ?? null,
  };
});

/** A service of the account as its customer sees it. */
export const view = Effect.fn("Services.view")(function* (id: ServiceId) {
  const { customer } = yield* Account;
  return (yield* details(id, customer.id)).own;
});

/** A service as staff see it. */
export const staffView = Effect.fn("Services.staffView")(function* (id: ServiceId) {
  const { own, rest, customer, ending, first: firstPeriod, panel } = yield* details(id);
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
      "remindsWhileSpared",
      "suspendedOn",
      "suspensionRemark",
      "subscription",
      "gateway",
      "notes",
      "anchorDay",
    ]),
    move:
      move === undefined || Predicate.isNull(move.periodEnd) ? null : { day: move.periodEnd, invoice: move.invoice },
    customer,
    cancellation: ending,
    fields: yield* CustomFields.filledFields({ _tag: "Service", serviceId: id, productId: rest.productId }, "staff"),
    item: yield* known(Effect.succeed(itemIn(rest))),
    first: firstPeriod,
    billing: yield* known(Effect.succeed(billingIn(rest))),
    promotion: rest.promotion?.code ?? null,
    hasPassword: Predicate.isNotNull(rest.password),
    panel,
    account: yield* PanelChoices.view(rest, rest.product),
    failedSetup: rest.status === "pending" ? yield* Failures.setupOf(id) : null,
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
    servers: Array.map(
      yield* read.query.servers.findMany({
        columns: { id: true, name: true, module, disabled: true, maxAccounts: true },
        extras: { accounts: ({ id }) => accountsAt(read, id) },
        with: { packages: { columns: { name: true }, orderBy: { name: "asc" } } },
        orderBy: { groupName: "asc", name: "asc", id: "asc" },
      }),
      ({ accounts, disabled, maxAccounts, packages, ...server }) => ({
        ...server,
        isOpen: !disabled && (maxAccounts === null || accounts < maxAccounts),
        packages: Array.map(packages, Struct.get("name")),
      }),
    ),
  } satisfies ServicePlaces;
}).pipe(Effect.withSpan("Services.places"));
