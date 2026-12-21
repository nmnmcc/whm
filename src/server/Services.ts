/** The records of services: what paying, cancelling and editing them changes. The panels are spoken to by jobs. */
import { and, eq, getColumns, inArray, or } from "drizzle-orm";
import { Array, Effect, Option, Predicate, Struct, Schema } from "effect";

import { ServiceAction } from "#domain/Activity";
import * as CalendarDate from "#domain/CalendarDate";
import type { Choices } from "#domain/Choice";
import * as Cycle from "#domain/Cycle";
import type { CustomerId, ServiceAddonId, ServiceId } from "#domain/Ids";
import { actionsOf, MachineAction } from "#domain/Modules";
import { pageOf, size } from "#domain/Page";
import {
  Billing,
  type Cancellation,
  type CancelRequestEntry,
  type CancelRequestFilter,
  type ServiceEdit,
  type ServiceFilter,
  type ServicePlaces,
  type ServiceView,
  type StaffServiceEntry,
  type StaffServiceFilter,
  type StaffServiceView,
} from "#domain/Services";
import type { Taxation } from "#domain/TaxRules";
import { toAscii } from "#domain/Text";
import { isLiveService, OpenServiceStatus, type ServiceStatus } from "#domain/Vocabulary";

import { Actor } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching } from "./database/Search.ts";
import * as Invoices from "./Invoices.ts";
import { provision } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import {
  Account,
  accountWording,
  asked,
  auditAccount,
  known,
  Office,
  officeWording,
  withAccount,
} from "./Operation.ts";
import { ofInvoice, ofName, ofOrder, ofPayer, ofProduct, payerFrom } from "./Reference.ts";
import { Vault } from "./security/Vault.ts";
import * as Taxes from "./Taxes.ts";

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
export const reference = Effect.fn("Services.reference")(function* ({ id, domain, productId }: Service) {
  if (Predicate.isNotNull(domain)) return { serviceId: id, service: domain };
  const { read } = yield* Database;
  const { translate } = yield* officeWording;
  const product = yield* known(read.query.products.findFirst({ where: { id: productId } }));
  return { serviceId: id, service: translate(product.name) };
});

/** Whether a service is suspended for a debt, and not for what staff decided. */
export const isSuspendedOverdue = ({ status, suspension }: Pick<Service, "status" | "suspension">): boolean =>
  status === "suspended" && suspension?._tag === "Overdue";

const states: Readonly<Record<ServiceAction, ReadonlyArray<ServiceStatus>>> = {
  create: ["pending"],
  suspend: ["active", "suspended"],
  unsuspend: ["suspended"],
  terminate: ["pending", "active", "suspended", "cancelled", "fraud"],
  change: ["active", "suspended"],
  password: ["active"],
  login: ["active"],
  start: ["active"],
  shutdown: ["active"],
  reboot: ["active"],
  reinstall: ["active"],
};

/** Whether an action makes sense for a service as it is now. */
export const isPossible = (action: ServiceAction, { status }: Pick<Service, "status">): boolean =>
  Array.contains(states[action], status);

const isOfState = Schema.is(ServiceAction.pick(["create", "suspend", "unsuspend", "terminate"]));
const isMachineAction = Schema.is(MachineAction);

export const update = (id: ServiceId, values: Partial<typeof tables.services.$inferInsert>) =>
  Writer.use((writer) => writer.update(tables.services).set(values).where(eq(tables.services.id, id)));

export const updateAddon = (id: ServiceAddonId, values: Partial<typeof tables.serviceAddons.$inferInsert>) =>
  Writer.use((writer) => writer.update(tables.serviceAddons).set(values).where(eq(tables.serviceAddons.id, id)));

/** Gives a service the time that is paid for, and sets it up or lifts its suspension if that waited for the money. */
export const paid = Effect.fn("Services.paid")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const { settings, today } = yield* Office;
  const { nextDue, nextInvoice, ...service } = yield* serviceFrom(id);
  if (Predicate.isNotNull(nextDue) && Predicate.isNotNull(nextInvoice)) {
    const lines = yield* read.query.invoiceItems.findMany({
      where: { serviceId: id, kind: "service", ...Invoices.settled },
    });
    const days = Invoices.advance({ nextDue, nextInvoice }, lines);
    yield* update(id, { ...days, anchorDay: Cycle.anchorFrom(days.nextDue, service.anchorDay) });
    const isCurrent = !CalendarDate.isBefore(days.nextDue, today);
    if (isSuspendedOverdue(service) && isCurrent && settings.unsuspendWhenPaid) yield* provision(id, "unsuspendPaid");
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
    where: { serviceAddonId: id, ...Invoices.settled },
  });
  yield* updateAddon(id, Invoices.advance({ nextDue, nextInvoice }, lines));
});

/** The unpaid lines about a service: its own, those of its add-ons and those of upgrades that wait for payment. */
export const unpaidLines = Effect.fn("Services.unpaidLines")(function* (id: ServiceId) {
  const { read } = yield* Database;
  const { invoiceItems: items, invoices, serviceAddons, upgrades } = tables;
  return yield* read
    .select({ ...getColumns(items), hold: invoices.hold })
    .from(items)
    .innerJoin(invoices, eq(invoices.id, items.invoiceId))
    .where(
      and(
        eq(invoices.status, "unpaid"),
        eq(items.standing, "billed"),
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

/** The day up to which something is paid for, if what lines have paid for turns out to be unpaid. */
const dueAgain = (nextDue: CalendarDate.CalendarDate | null, lines: ReadonlyArray<Invoices.Item>) =>
  Predicate.isNull(nextDue) ? {} : { nextDue: Invoices.resumeAt(nextDue, lines) };

/** Takes back the time that lines were to pay for. */
export const retract = ({ id, nextDue }: Pick<Service, "id" | "nextDue">, lines: ReadonlyArray<Invoices.Item>) =>
  update(id, dueAgain(nextDue, lines));

export const retractAddon = (
  { id, nextDue }: Pick<typeof tables.serviceAddons.$inferSelect, "id" | "nextDue">,
  lines: ReadonlyArray<Invoices.Item>,
) => updateAddon(id, dueAgain(nextDue, lines));

/** Has a service billed again from the first day of the lines that were withdrawn. */
export const rebill = ({ id, nextInvoice }: Pick<Service, "id" | "nextInvoice">, lines: ReadonlyArray<Invoices.Item>) =>
  Predicate.isNull(nextInvoice) ? Effect.void : update(id, { nextInvoice: Invoices.resumeAt(nextInvoice, lines) });

export const rebillAddon = (
  { id, nextInvoice }: Pick<typeof tables.serviceAddons.$inferSelect, "id" | "nextInvoice">,
  lines: ReadonlyArray<Invoices.Item>,
) =>
  Predicate.isNull(nextInvoice) ? Effect.void : updateAddon(id, { nextInvoice: Invoices.resumeAt(nextInvoice, lines) });

/** Takes what is unpaid for a service off its invoices. Should it be billed again, that resumes where it stopped. */
export const unbill = Effect.fn("Services.unbill")(function* (service: Service) {
  const { read } = yield* Database;
  const { messages } = yield* accountWording;
  const lines = yield* unpaidLines(service.id);
  yield* Invoices.unbill(lines, messages.invoice.serviceEnds);
  yield* rebill(
    service,
    Array.filter(lines, ({ kind }) => kind === "service"),
  );
  const addons = yield* read.query.serviceAddons.findMany({ where: { serviceId: service.id } });
  yield* Effect.forEach(
    addons,
    (addon) =>
      rebillAddon(
        addon,
        Array.filter(lines, ({ serviceAddonId }) => serviceAddonId === addon.id),
      ),
    { discard: true },
  );
});

/** Asks for the end of a service, now or when the time that is paid for ends. Nothing more is billed. */
export const requestCancellation = Effect.fn("Services.requestCancellation")(function* (
  id: ServiceId,
  { kind, reason }: Cancellation,
) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { settings } = yield* Office;
  if (actor._tag === "User" && !settings.cancellation) return yield* refuse("cancellation_not_offered");
  const service = yield* serviceOf(id);
  if (!isLiveService(service.status)) return yield* refuse("service_not_active");
  yield* writer.insert(tables.cancelRequests).values({ serviceId: id, kind, reason });
  yield* unbill(service);
  if (kind === "immediate") yield* provision(id, "terminateRequested");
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

/** Changes the record of a service, and nothing at its panel. */
export const edit = Effect.fn("Services.edit")(function* (
  id: ServiceId,
  { password, billing, ...values }: ServiceEdit,
) {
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
    .where(and(eq(serviceAddons.serviceId, service.id), inArray(serviceAddons.status, OpenServiceStatus.literals)));
});

/** The password of a service at its panel, for staff who help with it. The log keeps that it was shown. */
export const password = Effect.fn("Services.password")(function* (id: ServiceId) {
  const vault = yield* Vault;
  const service = yield* serviceOf(id);
  const sealed = yield* asked(Effect.succeed(service.password ?? undefined));
  yield* auditAccount({ _tag: "ServicePasswordShown", ...(yield* reference(service)) });
  return yield* vault.open("service", sealed);
});

const select = Effect.fnUntraced(function* (filter: StaffServiceFilter) {
  const { read } = yield* Database;
  const { before, customerId, orderId, productId, search, serverId, status } = filter;
  return yield* read.query.services.findMany({
    where: {
      id: after(before),
      customerId: given(customerId),
      orderId: given(orderId),
      productId: given(productId),
      serverId: given(serverId),
      status: given(status),
      RAW: ({ domain, username }) =>
        given(or(matching(search, [username]), matching(search === undefined ? undefined : toAscii(search), [domain]))),
    },
    columns: {
      id: true,
      domain: true,
      status: true,
      cycle: true,
      recurringAmount: true,
      nextDue: true,
      username: true,
    },
    with: { product: { columns: { ...ofProduct.columns, taxable: true } }, customer: ofPayer },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});

type Found = Effect.Success<ReturnType<typeof select>>[number];

const entryOf =
  (taxation: Taxation) =>
  ({ recurringAmount, product, customer: payer, ...service }: Found): StaffServiceEntry => {
    const { customer, due } = payerFrom(payer, taxation);
    return { ...service, product: product.name, recurring: due(recurringAmount, product), customer };
  };

/** The services that match, the newest first. */
export const staffList = Effect.fn("Services.staffList")(function* (filter: StaffServiceFilter) {
  return pageOf(Array.map(yield* select(filter), entryOf(yield* Taxes.now)));
});

/** The services of the account, the newest first. */
export const list = Effect.fn("Services.list")(function* (filter: ServiceFilter) {
  const { customer } = yield* Account;
  const entries = Array.map(yield* select({ ...filter, customerId: customer.id }), entryOf(yield* Taxes.now));
  return pageOf(Array.map(entries, Struct.omit(["customer", "username"])));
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

const details = Effect.fnUntraced(function* (id: ServiceId, customerId?: CustomerId) {
  const { read } = yield* Database;
  const service = yield* asked(
    read.query.services.findFirst({
      where: { id, customerId: given(customerId) },
      columns: { customerId: false, orderId: false, promotionId: false, moduleData: false },
      with: {
        product: { columns: { ...ofProduct.columns, module: true, taxable: true } },
        customer: ofPayer,
        order: ofOrder,
        server: { columns: { hostname: true, nameservers: true } },
        promotion: { columns: { code: true } },
        addons: { orderBy: { id: "asc" } },
        cancelRequests: { where: { done: false }, columns: { kind: true } },
      },
    }),
  );
  const { product, customer: payer, firstAmount, addons, cancelRequests, ...rest } = service;
  const { customer, due, money } = payerFrom(payer, yield* Taxes.now);
  const own: ServiceView = {
    ...Struct.pick(rest, [
      "id",
      "domain",
      "status",
      "cycle",
      "nextDue",
      "productId",
      "order",
      "registeredOn",
      "username",
      "ip",
      "server",
      "suspension",
      "choices",
    ]),
    product: product.name,
    recurring: due(rest.recurringAmount, product),
    options: yield* chosen(rest.choices),
    addons: Array.map(addons, ({ recurringAmount, ...addon }) => ({
      ...Struct.pick(addon, ["id", "name", "status", "cycle", "nextDue"]),
      recurring: due(recurringAmount, addon),
    })),
    cancellation: cancelRequests[0]?.kind ?? null,
  };
  return { own, rest, customer, first: money(firstAmount), panel: product.module };
});

/** A service of the account as its customer sees it. */
export const view = Effect.fn("Services.view")(function* (id: ServiceId) {
  const { customer } = yield* Account;
  return (yield* details(id, customer.id)).own;
});

/** A service as staff see it. */
export const staffView = Effect.fn("Services.staffView")(function* (id: ServiceId) {
  const { own, rest, customer, first, panel } = yield* details(id);
  const { read } = yield* Database;
  const move = yield* read.query.invoiceItems.findFirst({
    where: { serviceId: id, moves: true, ...Invoices.unpaid },
    columns: { periodEnd: true },
    with: { invoice: ofInvoice },
  });
  return {
    ...own,
    ...Struct.pick(rest, ["serverId", "terminatedOn", "overdueExempt", "gateway", "notes", "anchorDay"]),
    move:
      move === undefined || Predicate.isNull(move.periodEnd) ? null : { day: move.periodEnd, invoice: move.invoice },
    customer,
    first,
    agreed: rest.recurringAmount,
    promotion: rest.promotion?.code ?? null,
    hasPassword: Predicate.isNotNull(rest.password),
    panel,
    // Without a panel there is only the state that can be changed. What a machine can do depends on its panel.
    actions: Array.filter(
      ServiceAction.literals,
      (action) =>
        isPossible(action, rest) &&
        (Predicate.isNull(panel)
          ? isOfState(action)
          : !isMachineAction(action) || Array.contains(actionsOf(panel), action)),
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
        columns: { id: true, domain: true, nextDue: true },
        with: { product: ofProduct, customer: ofName },
      },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf(
    Array.map(found, ({ service: { id, domain, nextDue, product, customer }, ...request }): CancelRequestEntry => ({
      ...request,
      service: { id, domain, product: product.name },
      customer,
      nextDue,
    })),
  );
});
