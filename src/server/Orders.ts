/** From a cart to services, domains and the invoice that pays for them. */
import { and, eq, inArray } from "drizzle-orm";
import { Array, Effect, Option, Predicate, Redacted, Struct } from "effect";

import type { CartDomain } from "#domain/Cart";
import { after as daysAfter, isRecurring } from "#domain/Cycle";
import type { CustomerId, OrderId, ServiceId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import type {
  OrderFilter,
  OrderView,
  Placement,
  StaffOrderEntry,
  StaffOrderFilter,
  StaffOrderView,
  Withdrawal,
} from "#domain/Orders";
import { pageOf, size } from "#domain/Page";
import type { Registrant } from "#domain/Registrant";
import { isLiveService, type ServiceStatus } from "#domain/Vocabulary";

import { Actor, columns } from "./Actor.ts";
import * as Affiliates from "./Affiliates.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching } from "./database/Search.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer, mailStaff, provision } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Account, asked, auditAccount, first, known, Office, withAccount } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import { ofCustomer, ofInvoice, ofService, serviceName } from "./Reference.ts";
import * as Renewals from "./Renewals.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";
import * as Services from "./Services.ts";
import * as Stock from "./Stock.ts";

/** What everything in an order has from it. */
interface Ordered {
  readonly record: { readonly orderId: OrderId; readonly gateway: GatewayName | null };
  /** Whether its first period counts as paid, as nothing is invoiced for it. */
  readonly isPaid: boolean;
}

/** Records a service that was ordered, and gives the lines that bill it. */
const addService = Effect.fnUntraced(function* (
  { isPaid, record }: Ordered,
  priced: Pricing.PricedService,
  parentId: ServiceId | null,
) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const { anchorDay, cycle, lines, period, product } = priced;
  // An add-on for a service that is due today begins with the next invoice of that.
  const billedFrom = period?.end ?? today;
  const billed = isRecurring(cycle)
    ? {
        nextDue: isPaid ? billedFrom : today,
        nextInvoice: billedFrom,
        completesOn: Predicate.isNull(product.periods)
          ? null
          : daysAfter(cycle, billedFrom, product.periods - (period === undefined ? 0 : 1), anchorDay),
      }
    : {};
  const { id } = yield* known(
    first(
      writer
        .insert(tables.services)
        .values({
          ...Struct.pick(priced, [
            "anchorDay",
            "choices",
            "cycle",
            "domain",
            "firstAmount",
            "promotionId",
            "quantity",
            "recurringAmount",
          ]),
          customerId: customer.id,
          ...record,
          parentId,
          productId: product.id,
          registeredOn: today,
          ...billed,
        })
        .returning({ id: tables.services.id }),
    ),
  );
  return { id, parentId, product, lines: Array.map(lines, (line): Invoices.Line => ({ ...line, serviceId: id })) };
});

/** Records the services that an entry of a cart comes to, each with its add-ons. */
const addItem = Effect.fnUntraced(function* (ordered: Ordered, item: Pricing.PricedItem) {
  const services = yield* Effect.forEach(Array.replicate(item, item.services), () =>
    Effect.gen(function* () {
      const service = yield* addService(ordered, item, item.parentId);
      const addons = yield* Effect.forEach(item.addons, (addon) => addService(ordered, addon, service.id));
      return [service, ...addons];
    }),
  );
  return Array.flatten(services);
});

/** What an order takes off the stock. */
const countedIn = (items: ReadonlyArray<Pricing.PricedItem>): ReadonlyArray<Stock.Counted> =>
  Array.flatMap(items, (item) =>
    Array.map([item, ...item.addons], ({ product, quantity }) => ({
      productId: product.id,
      quantity: quantity * item.services,
    })),
  );

const sealed = (domain: CartDomain) =>
  Predicate.isNull(domain.authCode)
    ? Effect.succeed(null)
    : Vault.use((vault) => vault.seal("authCode", Redacted.make(domain.authCode ?? "")));

const addDomain = Effect.fnUntraced(function* (
  { isPaid, record }: Ordered,
  priced: Pricing.PricedDomain,
  registrant: Registrant,
) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { item, tld, firstAmount, recurringAmount, period, line } = priced;
  const { id } = yield* known(
    first(
      writer
        .insert(tables.domains)
        .values({
          ...record,
          customerId: customer.id,
          name: item.name,
          registrar: tld.registrar,
          kind: item.kind,
          years: item.years,
          firstAmount,
          recurringAmount,
          registeredOn: period.start,
          nextDue: isPaid ? period.end : period.start,
          nextInvoice: period.end,
          idProtection: item.idProtection && tld.idProtection,
          authCode: yield* sealed(item),
          registrant,
          nameservers: item.nameservers,
        })
        .returning({ id: tables.domains.id }),
    ),
  );
  return { ...line, domainId: id } satisfies Invoices.Line;
});

const addDomains = Effect.fnUntraced(function* (
  ordered: Ordered,
  domains: ReadonlyArray<Pricing.PricedDomain>,
  registrant: Registrant | null,
) {
  if (domains.length === 0) return [];
  if (Predicate.isNull(registrant)) return yield* Ledger.refuse("registrant_required");
  return yield* Effect.forEach(domains, (domain) => addDomain(ordered, domain, registrant));
});

/** How an order is recorded, whoever places it. */
interface Booking extends Pick<Placement, "gateway" | "notes" | "registrant"> {
  readonly isPaid: boolean;
}

/** Records what comes of a cart that is priced: services and domains that wait to be set up, and the lines for them. */
export const book = Effect.fn("Orders.book")(function* (
  { domains, products, promotion, renewals, totals }: Renewals.PricedCart,
  { gateway, isPaid, notes, registrant }: Booking,
) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  if (customer.status === "closed") return yield* Ledger.refuse("account_closed");
  yield* Stock.take(countedIn(products));
  const order = yield* known(
    first(
      writer
        .insert(tables.orders)
        .values({
          customerId: customer.id,
          promotionId: promotion?.id ?? null,
          number: yield* Tokens.text(10, "0123456789"),
          total: totals.total,
          placedOn: today,
          ip: columns(actor).ip,
          notes,
        })
        .returning(),
    ),
  );
  const ordered: Ordered = { record: { orderId: order.id, gateway }, isPaid };
  const services = Array.flatten(yield* Effect.forEach(products, (item) => addItem(ordered, item)));
  const registered = yield* addDomains(ordered, domains, registrant);
  yield* Renewals.prepare(renewals);
  yield* auditAccount({ _tag: "OrderPlaced", orderId: order.id, order: order.number });
  yield* Effect.forEach(
    Array.filter(services, ({ product }) => product.setup === "order"),
    ({ id }) => provision(id, "create"),
    { discard: true },
  );
  return {
    order,
    services,
    domains: Array.map(registered, Struct.get("domainId")),
    lines: [...Array.flatMap(services, Struct.get("lines")), ...registered, ...Array.map(renewals, Struct.get("line"))],
  };
});

/**
 * Turns a cart into services and domains that wait to be set up, and raises
 * the invoice for them.
 */
export const place = Effect.fn("Orders.place")(function* (placement: Placement) {
  const { cart, gateway, referrer } = placement;
  const actor = yield* Actor;
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  yield* Limits.allowOrder(customer.id);
  if (actor._tag === "Customer" && settings.verifyEmail && Predicate.isNull(customer.verifiedAt)) {
    return yield* Ledger.refuse("email_not_verified");
  }
  if (Predicate.isNotNull(cart.promotion)) yield* Pricing.lockPromotion(cart.promotion);
  const priced = yield* Renewals.cart(cart, yield* Pricing.buyerOf(customer));
  const { total } = priced.totals;
  if (placement.total !== undefined && placement.total !== total) return yield* Ledger.refuse("price_changed");
  const { lines, order, services } = yield* book(priced, { ...placement, isPaid: false });
  const affiliate = yield* Affiliates.referrerOf(referrer);
  if (affiliate !== undefined) {
    // An add-on earns nothing by itself.
    const referred = Array.filter(services, ({ parentId }) => parentId === null);
    yield* Affiliates.refer(affiliate.id, Array.map(referred, Struct.get("id")));
  }
  yield* mailCustomer(customer.id, { _tag: "OrderConfirmation", orderId: order.id });
  yield* mailStaff({ _tag: "StaffNewOrder", orderId: order.id });
  const invoice = yield* Invoices.raise({
    lines,
    due: today,
    orderId: order.id,
    gateway: gateway ?? undefined,
    announce: true,
  });
  return { order, invoice };
});

const find = (id: OrderId) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { customer } = yield* Account;
    return yield* read.query.orders.findFirst({
      where: { id, customerId: customer.id },
      with: {
        invoice: { columns: { id: true, status: true } },
        services: { columns: { id: true, productId: true, status: true }, with: { product: true } },
        domains: { columns: { id: true } },
      },
    });
  });

/** Runs an effect on the locked account of the customer whose order it is. */
export const withOwnerOf =
  (id: OrderId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { customerId } = yield* asked(
        writer.query.orders.findFirst({ where: { id }, columns: { customerId: true } }),
      );
      return yield* withAccount(customerId)(effect);
    });

const reference = ({ id, number }: { readonly id: OrderId; readonly number: string }) => ({
  orderId: id,
  order: number,
});

type Found = NonNullable<Effect.Success<ReturnType<typeof find>>>;

/** Sets up what waited for the order to be accepted. What waits for its payment goes on waiting. */
const activate = Effect.fnUntraced(function* (order: Found) {
  const writer = yield* Writer;
  yield* writer.update(tables.orders).set({ status: "active" }).where(eq(tables.orders.id, order.id));
  yield* Effect.forEach(
    Array.filter(order.services, ({ status, product }) => status === "pending" && product?.setup === "accept"),
    (service) => provision(service.id, "create"),
    { discard: true },
  );
  yield* auditAccount({ _tag: "OrderAccepted", ...reference(order) });
});

/** Accepts an order that waits for staff. */
export const accept = Effect.fn("Orders.accept")(function* (id: OrderId) {
  const order = yield* asked(find(id));
  return order.status === "pending" ? yield* activate(order) : yield* Ledger.refuse("order_not_pending");
});

/** Accepts an order that staff have placed themselves, unless that has happened already because it is paid. */
export const acceptOwn = Effect.fn("Orders.acceptOwn")(function* (id: OrderId) {
  const order = yield* known(find(id));
  if (order.status === "pending") yield* activate(order);
});

/** An order that only renews what there is leaves nothing to look at. */
const addsNothing = ({ domains, services }: Found): boolean =>
  Array.isReadonlyArrayEmpty(services) && Array.isReadonlyArrayEmpty(domains);

/** Accepts an order because it is paid, if the operator wants that. */
export const paid = Effect.fn("Orders.paid")(function* (id: OrderId) {
  const { settings } = yield* Office;
  const order = yield* known(find(id));
  if (order.status === "pending" && (settings.acceptPaidOrders || addsNothing(order))) yield* activate(order);
});

const isRunning = ({ status }: { readonly status: ServiceStatus }) => isLiveService(status);

/** Withdraws an order: whatever was not set up yet, and what is unpaid for it. What runs already is owed for. */
export const withdraw = Effect.fn("Orders.withdraw")(function* (id: OrderId, status: Withdrawal) {
  const writer = yield* Writer;
  const { orders, services, domains } = tables;
  const order = yield* asked(find(id));
  if (order.status === "cancelled" || order.status === "fraud") return yield* Ledger.refuse("order_not_pending");
  yield* writer.update(orders).set({ status }).where(eq(orders.id, id));
  const ended = yield* writer
    .update(services)
    .set({ status })
    .where(and(eq(services.orderId, id), eq(services.status, "pending")))
    .returning({ id: services.id, productId: services.productId, quantity: services.quantity });
  yield* Effect.forEach(ended, Services.endAddons, { discard: true });
  yield* writer
    .update(domains)
    .set({ status })
    .where(and(eq(domains.orderId, id), inArray(domains.status, ["pending", "pending_transfer"])));
  yield* Stock.giveBack(ended);
  if (Predicate.isNotNullish(order.invoice) && order.invoice.status === "unpaid") {
    const running = new Set(Array.map(Array.filter(order.services, isRunning), Struct.get("id")));
    const { items } = yield* Ledger.invoiceOf(order.invoice.id);
    yield* Invoices.unbill(Array.filter(items, ({ serviceId }) => serviceId === null || !running.has(serviceId)));
  }
  return yield* auditAccount({ _tag: status === "fraud" ? "OrderMarkedFraud" : "OrderCancelled", ...reference(order) });
});

const select = Effect.fnUntraced(function* ({ before, customerId, search, status }: StaffOrderFilter) {
  const { read } = yield* Database;
  return yield* read.query.orders.findMany({
    where: {
      id: after(before),
      customerId: given(customerId),
      status: given(status),
      RAW: ({ number }) => given(matching(search, [number])),
    },
    columns: { id: true, number: true, status: true, total: true, placedOn: true },
    with: { customer: ofCustomer, invoice: ofInvoice },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});

const entryOf = ({
  total: amount,
  customer: { money: currency, ...customer },
  ...order
}: Effect.Success<ReturnType<typeof select>>[number]): StaffOrderEntry => ({
  ...order,
  total: { amount, currency },
  customer,
});

/** The orders that match, the newest first. */
export const staffList = Effect.fn("Orders.staffList")(function* (filter: StaffOrderFilter) {
  return pageOf(Array.map(yield* select(filter), entryOf));
});

/** The orders of the account, the newest first. */
export const list = Effect.fn("Orders.list")(function* (filter: OrderFilter) {
  const { customer } = yield* Account;
  const found = yield* select({ ...filter, customerId: customer.id });
  return pageOf(Array.map(found, (order) => Struct.omit(entryOf(order), ["customer"])));
});

const details = Effect.fnUntraced(function* (id: OrderId, customerId?: CustomerId) {
  const { read } = yield* Database;
  const { ip, customer, invoice, promotion, services, total, ...order } = yield* asked(
    read.query.orders.findFirst({
      where: { id, customerId: given(customerId) },
      columns: { id: true, number: true, status: true, total: true, placedOn: true, notes: true, ip: true },
      with: {
        customer: ofCustomer,
        invoice: {
          ...ofInvoice,
          with: {
            items: {
              columns: { periodStart: true, periodEnd: true },
              where: { kind: "service", service: { OR: [{ orderId: { isNull: true } }, { orderId: { ne: id } }] } },
              with: { service: { columns: ofService.columns, with: ofService.with } },
              orderBy: { id: "asc" },
            },
          },
        },
        promotion: { columns: { code: true } },
        services: {
          columns: { ...ofService.columns, parentId: true, status: true, quantity: true },
          with: ofService.with,
          orderBy: { id: "asc" },
        },
        domains: {
          columns: { id: true, name: true, kind: true, years: true, status: true },
          orderBy: { id: "asc" },
        },
      },
    }),
  );
  const { money: currency, ...owner } = customer;
  const own: OrderView = {
    ...order,
    invoice: invoice === null ? null : Struct.omit(invoice, ["items"]),
    renewals: Array.getSomes(
      Array.map(invoice?.items ?? [], ({ periodEnd: end, periodStart: start, service }) =>
        Predicate.isNull(service) || Predicate.isNull(start) || Predicate.isNull(end)
          ? Option.none()
          : Option.some({ ...serviceName(service), period: { start, end } }),
      ),
    ),
    total: { amount: total, currency },
    promotion: promotion?.code ?? null,
    services: Array.map(services, (service) => ({
      ...serviceName(service),
      ...Struct.pick(service, ["parentId", "status", "quantity"]),
    })),
  };
  return { own, customer: owner, ip };
});

/** An order of the account as its customer sees it. */
export const view = Effect.fn("Orders.view")(function* (id: OrderId) {
  const { customer } = yield* Account;
  return (yield* details(id, customer.id)).own;
});

/** An order as staff see it. */
export const staffView = Effect.fn("Orders.staffView")(function* (id: OrderId) {
  const { own, ...others } = yield* details(id);
  return { ...own, ...others } satisfies StaffOrderView;
});
