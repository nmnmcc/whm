/** The records of services: what paying, cancelling and editing them changes. The panels are spoken to by jobs. */
import { and, eq, getColumns, inArray, or } from "drizzle-orm";
import { Array, Effect, pipe, Predicate, Result, Schema } from "effect";

import { Price } from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { ProductId, ServerId, type ServiceAddonId, ServiceId } from "#domain/Ids";
import { HostName, Notes, OptionalLine } from "#domain/Text";
import { CancelKind, isLiveService, ServiceStatus } from "#domain/Vocabulary";

import { Actor } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Invoices from "./Invoices.ts";
import { provision } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { Account, asked, auditAccount, known, Office, officeWording } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";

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

/** A service as the log refers to it: by its domain, or else by its product. */
export const reference = Effect.fn("Services.reference")(function* ({ id, domain, productId }: Service) {
  if (Predicate.isNotNull(domain)) return { serviceId: id, service: domain };
  const { read } = yield* Database;
  const { translate } = yield* officeWording;
  const product = yield* known(read.query.products.findFirst({ where: { id: productId } }));
  return { serviceId: id, service: translate(product.name) };
});

const update = (id: ServiceId, values: Partial<typeof tables.services.$inferInsert>) =>
  Writer.use((writer) => writer.update(tables.services).set(values).where(eq(tables.services.id, id)));

const updateAddon = (id: ServiceAddonId, values: Partial<typeof tables.serviceAddons.$inferInsert>) =>
  Writer.use((writer) => writer.update(tables.serviceAddons).set(values).where(eq(tables.serviceAddons.id, id)));

/** Moves the days up to which something is paid for and invoiced over the periods that are paid. */
export const advance = (
  {
    nextDue,
    nextInvoice,
  }: { readonly nextDue: CalendarDate.CalendarDate; readonly nextInvoice: CalendarDate.CalendarDate },
  paid: Parameters<typeof Invoices.paidThrough>[1],
) => {
  const due = Invoices.paidThrough(nextDue, paid);
  return { nextDue: due, nextInvoice: CalendarDate.max(nextInvoice, due) };
};

/** Gives a service the time that is paid for, and sets it up or lifts its suspension if that waited for the money. */
export const paid = Effect.fn("Services.paid")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const { nextDue, nextInvoice, ...service } = yield* serviceFrom(id);
  if (Predicate.isNotNull(nextDue) && Predicate.isNotNull(nextInvoice)) {
    const lines = yield* read.query.invoiceItems.findMany({
      where: { serviceId: id, kind: "service", invoice: { status: "paid" } },
    });
    const days = advance({ nextDue, nextInvoice }, lines);
    yield* update(id, days);
    const isCurrent = !CalendarDate.isBefore(days.nextDue, today);
    const isLifted =
      service.status === "suspended" &&
      service.suspension?._tag === "Overdue" &&
      isCurrent &&
      settings.unsuspendWhenPaid;
    if (isLifted) yield* provision(id, "unsuspend");
  }
  const product = yield* known(read.query.products.findFirst({ where: { id: service.productId } }));
  if (service.status === "pending" && product.setup === "payment") yield* provision(id, "create");
});

/** Gives an add-on the time that is paid for. */
export const addonPaid = Effect.fn("Services.addonPaid")(function* (id: ServiceAddonId) {
  const { read } = yield* Database;
  const { nextDue, nextInvoice, status } = yield* known(read.query.serviceAddons.findFirst({ where: { id } }));
  if (status === "pending") yield* updateAddon(id, { status: "active" });
  if (Predicate.isNull(nextDue) || Predicate.isNull(nextInvoice)) return;
  const lines = yield* read.query.invoiceItems.findMany({
    where: { serviceAddonId: id, invoice: { status: "paid" } },
  });
  yield* updateAddon(id, advance({ nextDue, nextInvoice }, lines));
});

/** The unpaid lines about a service: its own, those of its add-ons and those of upgrades that wait for payment. */
export const unpaidLines = Effect.fn("Services.unpaidLines")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const { invoiceItems: items, invoices, serviceAddons, upgrades } = tables;
  return yield* read
    .select(getColumns(items))
    .from(items)
    .innerJoin(invoices, eq(invoices.id, items.invoiceId))
    .where(
      and(
        eq(invoices.status, "unpaid"),
        or(
          eq(items.serviceId, id),
          inArray(
            items.serviceAddonId,
            read.select({ id: serviceAddons.id }).from(serviceAddons).where(eq(serviceAddons.serviceId, id)),
          ),
          inArray(items.upgradeId, read.select({ id: upgrades.id }).from(upgrades).where(eq(upgrades.serviceId, id))),
        ),
      ),
    );
});

/** The first day that lines of a kind pay for. */
const firstDay = (lines: ReadonlyArray<Invoices.Item>, nextInvoice: CalendarDate.CalendarDate) =>
  pipe(
    lines,
    Array.filterMap(({ periodStart }) => Result.fromNullishOr(periodStart, () => undefined)),
    Array.reduce(nextInvoice, CalendarDate.min),
  );

/** Takes what is unpaid for a service off its invoices. Should it be billed again, that resumes where it stopped. */
export const unbill = Effect.fn("Services.unbill")(function* (service: Service) {
  const { read } = yield* Database;
  const lines = yield* unpaidLines(service.id);
  yield* Invoices.unbill(lines);
  if (Predicate.isNotNull(service.nextInvoice)) {
    const own = Array.filter(lines, ({ kind }) => kind === "service");
    yield* update(service.id, { nextInvoice: firstDay(own, service.nextInvoice) });
  }
  const addons = yield* read.query.serviceAddons.findMany({ where: { serviceId: service.id } });
  yield* Effect.forEach(
    addons,
    ({ id, nextInvoice }) =>
      Predicate.isNull(nextInvoice)
        ? Effect.void
        : updateAddon(id, {
            nextInvoice: firstDay(
              Array.filter(lines, ({ serviceAddonId }) => serviceAddonId === id),
              nextInvoice,
            ),
          }),
    { discard: true },
  );
});

export const Cancellation = Schema.Struct({ id: ServiceId, kind: CancelKind, reason: Notes });

/** Asks for the end of a service, now or when the time that is paid for ends. Nothing more is billed. */
export const requestCancellation = Effect.fn("Services.requestCancellation")(function* ({
  id,
  kind,
  reason,
}: typeof Cancellation.Type) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { settings } = yield* Office;
  if (actor._tag === "Customer" && !settings.cancellation) return yield* refuse("cancellation_not_offered");
  const service = yield* serviceOf(id);
  if (!isLiveService(service.status)) return yield* refuse("service_not_active");
  yield* writer.insert(tables.cancelRequests).values({ serviceId: id, kind, reason });
  yield* unbill(service);
  if (kind === "immediate") yield* provision(id, "terminate");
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

/** How something is billed. Only what recurs has a day on which it is due. */
export const Billing = Schema.TaggedUnion({
  Once: { cycle: Schema.Literals(["free", "onetime"]) },
  Recurring: { cycle: Cycle.Recurring, amount: Price, nextDue: CalendarDate.CalendarDate },
});

const billingColumns = Billing.match({
  Once: ({ cycle }) => ({ cycle, nextDue: null, nextInvoice: null }),
  Recurring: ({ cycle, amount, nextDue }) => ({
    cycle,
    recurringAmount: amount,
    nextDue,
    nextInvoice: nextDue,
    anchorDay: CalendarDate.dayOfMonth(nextDue),
  }),
});

export const Edit = Schema.Struct({
  id: ServiceId,
  productId: ProductId,
  serverId: Schema.NullOr(ServerId),
  status: ServiceStatus,
  domain: Schema.NullOr(HostName),
  username: OptionalLine,
  /** Left out if it shall stay. */
  password: Schema.optionalKey(Schema.Redacted(Schema.NonEmptyString)),
  ip: OptionalLine,
  /** Left out if it shall stay. */
  billing: Schema.optionalKey(Billing),
  overdueExempt: Schema.Boolean,
  notes: Notes,
});

/** Changes the record of a service, and nothing at its panel. */
export const edit = Effect.fn("Services.edit")(function* ({ id, password, billing, ...values }: typeof Edit.Type) {
  const vault = yield* Vault;
  const service = yield* serviceOf(id);
  yield* update(id, {
    ...values,
    ...(password === undefined ? {} : { password: yield* vault.seal("service", password) }),
    ...(billing === undefined ? {} : billingColumns(billing)),
  });
  yield* auditAccount({ _tag: "ServiceEdited", ...(yield* reference(service)) });
});

/** Ends the records of a service that does not exist any more. */
export const ended = Effect.fn("Services.ended")(function* (service: Service) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const { cancelRequests, serviceAddons } = tables;
  yield* unbill(service);
  const closed = yield* writer
    .update(cancelRequests)
    .set({ done: true })
    .where(and(eq(cancelRequests.serviceId, service.id), eq(cancelRequests.done, false)))
    .returning({ id: cancelRequests.id });
  const status = closed.length > 0 ? "cancelled" : "terminated";
  yield* update(service.id, { status, terminatedOn: today });
  yield* writer
    .update(serviceAddons)
    .set({ status })
    .where(
      and(eq(serviceAddons.serviceId, service.id), inArray(serviceAddons.status, ["pending", "active", "suspended"])),
    );
});
