/** From a cart to services, domains and the invoice that pays for them. */
import { and, eq, exists, inArray, sql } from "drizzle-orm";
import { Array, Effect, Order, Predicate, Record, Redacted, Result, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CartDomain } from "#domain/Cart";
import { isRecurring } from "#domain/Cycle";
import type { CustomerId, OrderId, ProductId } from "#domain/Ids";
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
import type { PaidOrder } from "#domain/Others";
import { pageOf, size } from "#domain/Page";
import type { Registrant } from "#domain/Registrant";
import { resolve } from "#domain/Translated";
import { isLiveService, type ServiceStatus } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { Actor, columns } from "./Actor.ts";
import * as Affiliates from "./Affiliates.ts";
import { isVerified } from "./Credentials.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching, searchable } from "./database/Search.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer, mailStaff, provision } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { Account, accountWording, asked, auditAccount, first, known, Office, withAccount } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import * as Pricing from "./Pricing.ts";
import { ofCustomer, ofInvoice, ofProduct } from "./Reference.ts";
import * as Renewals from "./Renewals.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";

/** Takes products off the stock. The database refuses to take more than there is. */
const takeStock = Effect.fnUntraced(function* (ids: ReadonlyArray<ProductId>, sign: 1 | -1) {
  const writer = yield* Writer;
  const { products } = tables;
  const counts = Array.sort(
    Record.toEntries(
      Record.map(
        Array.groupBy(ids, (id) => id),
        (same) => same.length,
      ),
    ),
    Order.mapInput(Order.String, ([id]: readonly [string, number]) => id),
  );
  yield* Effect.forEach(
    counts,
    ([id, count]) =>
      writer
        .update(products)
        .set({ stock: sql`${products.stock} - ${sign * count}` })
        .where(and(sql`${products.id} = ${id}`, sql`${products.stock} is not null`)),
    { discard: true },
  );
});

/** Records what was ordered of a product, and gives the lines that bill it. */
const addService = Effect.fnUntraced(function* (
  orderId: OrderId,
  gateway: GatewayName | null,
  priced: Pricing.PricedProduct,
) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const days = (cycle: Pricing.PricedProduct["cycle"], period: Pricing.PricedProduct["period"]) =>
    isRecurring(cycle) && period !== undefined
      ? { nextDue: today, nextInvoice: period.end }
      : { nextDue: null, nextInvoice: null };
  const { product, cycle, domain, choices, anchorDay, firstAmount, recurringAmount, promotionId, period } = priced;
  const { id } = yield* known(
    first(
      writer
        .insert(tables.services)
        .values({
          customerId: customer.id,
          orderId,
          productId: product.id,
          promotionId,
          domain,
          cycle,
          firstAmount,
          recurringAmount,
          anchorDay,
          registeredOn: today,
          choices,
          gateway,
          ...days(cycle, period),
        })
        .returning({ id: tables.services.id }),
    ),
  );
  const addons = yield* Effect.forEach(priced.addons, ({ addon, line, ...billed }) =>
    Effect.gen(function* () {
      const { id: serviceAddonId } = yield* known(
        first(
          writer
            .insert(tables.serviceAddons)
            .values({
              serviceId: id,
              addonId: addon.id,
              orderId,
              name: addon.name,
              cycle: billed.cycle,
              firstAmount: billed.firstAmount,
              recurringAmount: billed.recurringAmount,
              taxable: addon.taxable,
              anchorDay,
              registeredOn: today,
              ...days(billed.cycle, billed.period),
            })
            .returning({ id: tables.serviceAddons.id }),
        ),
      );
      return { ...line, serviceAddonId } satisfies Invoices.Line;
    }),
  );
  const lines: ReadonlyArray<Invoices.Line> = [
    ...Array.map(priced.lines, (line) => ({ ...line, serviceId: id })),
    ...addons,
  ];
  return { id, product, lines };
});

const sealed = (domain: CartDomain) =>
  Predicate.isNull(domain.authCode)
    ? Effect.succeed(null)
    : Vault.use((vault) => vault.seal("authCode", Redacted.make(domain.authCode ?? "")));

const addDomain = Effect.fnUntraced(function* (orderId: OrderId, priced: Pricing.PricedDomain, registrant: Registrant) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { item, tld, extras, firstAmount, premium, recurringAmount, period, line } = priced;
  const { id } = yield* known(
    first(
      writer
        .insert(tables.domains)
        .values({
          customerId: customer.id,
          orderId,
          name: item.name,
          registrar: tld.registrar,
          kind: item.kind,
          years: item.years,
          firstAmount,
          recurringAmount,
          registeredOn: period.start,
          nextDue: period.start,
          nextInvoice: period.end,
          authCode: yield* sealed(item),
          premium,
          registrant,
          nameservers: item.nameservers,
          language: item.language,
        })
        .returning({ id: tables.domains.id }),
    ),
  );
  const extraLines = yield* Effect.forEach(extras, (extra) =>
    Effect.map(Domains.addExtra(id, extra), (domainExtraId) => ({ ...extra.line, domainExtraId })),
  );
  return [{ ...line, domainId: id }, ...extraLines] satisfies ReadonlyArray<Invoices.Line>;
});

const addDomains = Effect.fnUntraced(function* (
  orderId: OrderId,
  domains: ReadonlyArray<Pricing.PricedDomain>,
  registrant: Registrant | null,
) {
  if (domains.length === 0) return [];
  if (Predicate.isNull(registrant)) return yield* Ledger.refuse("registrant_required");
  return Array.flatten(yield* Effect.forEach(domains, (domain) => addDomain(orderId, domain, registrant)));
});

/**
 * Turns a cart into services and domains that wait to be set up, and raises
 * the invoice for them.
 */
export const place = Effect.fn("Orders.place")(function* (placement: Placement) {
  const { cart, registrant, gateway, notes, referrer } = placement;
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  yield* Limits.allowOrder(customer.id);
  if (customer.status === "closed") return yield* Ledger.refuse("account_closed");
  if (gateway !== null && !Array.contains(yield* Payments.orderable, gateway)) {
    return yield* Ledger.refuse("gateway_disabled");
  }
  if (actor._tag === "User" && settings.verifyEmail && !(yield* isVerified(actor.id))) {
    return yield* Ledger.refuse("email_not_verified");
  }
  if (Predicate.isNotNull(cart.promotion)) yield* Pricing.lockPromotion(cart.promotion);
  const buyer = yield* Pricing.buyerOf(customer);
  const renewals = yield* Renewals.priced(cart.renewals, buyer);
  const priced = yield* Pricing.cart(cart, buyer, renewals);
  const { total } = priced.totals;
  if (placement.total !== undefined && placement.total !== total) return yield* Ledger.refuse("price_changed");
  yield* takeStock(
    Array.map(priced.products, ({ product }) => product.id),
    1,
  );
  const order = yield* known(
    first(
      writer
        .insert(tables.orders)
        .values({
          customerId: customer.id,
          promotionId: priced.promotion?.id ?? null,
          number: yield* Tokens.text(10, "0123456789"),
          total,
          placedOn: today,
          ip: columns(actor).ip,
          notes,
          toTell: settings.statistics !== null,
        })
        .returning(),
    ),
  );
  // Whoever orders is there again.
  if (customer.status === "inactive") yield* Accounts.mark("active");
  const services = yield* Effect.forEach(priced.products, (product) => addService(order.id, gateway, product));
  const domains = yield* addDomains(order.id, priced.domains, registrant);
  yield* Renewals.take(renewals);
  const affiliate = yield* Affiliates.referrerOf(referrer);
  if (affiliate !== undefined) yield* Affiliates.refer(affiliate.id, Array.map(services, Struct.get("id")));

  yield* auditAccount({ _tag: "OrderPlaced", orderId: order.id, order: order.number });
  yield* mailCustomer(customer.id, { _tag: "OrderConfirmation", orderId: order.id });
  yield* mailStaff({ _tag: "StaffNewOrder", orderId: order.id });
  yield* Effect.forEach(
    Array.filter(services, ({ product }) => product.setup === "order"),
    ({ id }) => provision(id, "create"),
    { discard: true },
  );
  const invoice = yield* Invoices.raise({
    lines: [
      ...Array.flatMap(services, Struct.get("lines")),
      ...domains,
      ...Array.flatMap(renewals, Struct.get("lines")),
    ],
    due: today,
    orderId: order.id,
    // It takes the place of a bill that would have been charged.
    owed:
      priced.products.length + priced.domains.length === 0 && Array.every(renewals, ({ domain }) => domain.autoRenew),
    gateway: gateway ?? undefined,
    announce: true,
  });
  return { order, invoice };
});

/**
 * The paid orders that the statistics of the operator have yet to learn of,
 * which they learn of now. A browser that fails to tell them does not try
 * again, as an order counted twice is worse than one not counted.
 */
export const tellPaid = Effect.gen(function* () {
  const writer = yield* Writer;
  const { currency, customer } = yield* Account;
  const { settings } = yield* Office;
  const { invoices, orders } = tables;
  const paid = writer
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(eq(invoices.id, orders.invoiceId), eq(invoices.status, "paid")));
  const told = yield* writer
    .update(orders)
    .set({ toTell: false })
    .where(and(eq(orders.customerId, customer.id), eq(orders.toTell, true), exists(paid)))
    .returning({ id: orders.id, number: orders.number, total: orders.total });
  const ids = Array.map(told, Struct.get("id"));
  const services = yield* writer.query.services.findMany({
    columns: { orderId: true, firstAmount: true },
    where: { orderId: { in: ids } },
    with: { product: { columns: { slug: true, name: true, kind: true } } },
  });
  const domains = yield* writer.query.domains.findMany({
    columns: { orderId: true, extension: true, firstAmount: true },
    where: { orderId: { in: ids } },
  });
  const shown = (amount: Amount.Amount) => Amount.format(amount, currency.decimals);
  return Array.map(told, ({ id, number, total }): PaidOrder => ({
    number,
    value: shown(total),
    currency: currency.code,
    items: [
      ...Array.filterMap(services, ({ firstAmount, orderId, product }) =>
        orderId === id
          ? Result.succeed({
              id: product.slug,
              name: resolve(product.name, [settings.language]),
              category: product.kind,
              price: shown(firstAmount),
            })
          : Result.failVoid,
      ),
      ...Array.filterMap(domains, ({ extension, firstAmount, orderId }) =>
        orderId === id && extension !== null
          ? Result.succeed({ id: extension, name: extension, category: "domain", price: shown(firstAmount) })
          : Result.failVoid,
      ),
    ],
  }));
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
        addons: { columns: { id: true } },
        domains: { columns: { id: true, status: true }, with: { tld: { columns: { acceptanceRequired: true } } } },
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
    Array.filter(order.services, ({ status, product }) => status === "pending" && product.setup === "accept"),
    (service) => provision(service.id, "create"),
    { discard: true },
  );
  yield* Domains.accepted(order.id);
  yield* auditAccount({ _tag: "OrderAccepted", ...reference(order) });
});

export const accept = Effect.fn("Orders.accept")(function* (id: OrderId) {
  const order = yield* asked(find(id));
  return order.status === "pending" ? yield* activate(order) : yield* Ledger.refuse("order_not_pending");
});

/** Accepts an order because it is paid, if the operator wants that and none of its domains has to wait for staff. */
export const paid = Effect.fn("Orders.paid")(function* (id: OrderId) {
  const { settings } = yield* Office;
  const order = yield* known(find(id));
  const waits = Array.some(order.domains, ({ status, tld }) => status === "pending" && tld.acceptanceRequired);
  if (settings.acceptPaidOrders && order.status === "pending" && !waits) yield* activate(order);
});

const isRunning = ({ status }: { readonly status: ServiceStatus }) => isLiveService(status);

/** Withdraws an order: whatever was not set up yet, and what is unpaid for it. What runs already is owed for. */
export const withdraw = Effect.fn("Orders.withdraw")(function* (id: OrderId, status: Withdrawal) {
  const writer = yield* Writer;
  const { orders, services, serviceAddons, domains } = tables;
  const order = yield* asked(find(id));
  if (order.status === "cancelled" || order.status === "fraud") return yield* Ledger.refuse("order_not_pending");
  yield* writer.update(orders).set({ status }).where(eq(orders.id, id));
  const ended = yield* writer
    .update(services)
    .set({ status })
    .where(and(eq(services.orderId, id), eq(services.status, "pending")))
    .returning({ productId: services.productId });
  yield* writer
    .update(serviceAddons)
    .set({ status })
    .where(and(eq(serviceAddons.orderId, id), eq(serviceAddons.status, "pending")));
  const unregistered = yield* writer
    .update(domains)
    .set({ status })
    .where(and(eq(domains.orderId, id), inArray(domains.status, ["pending", "pending_transfer"])))
    .returning({ id: domains.id });
  yield* Effect.forEach(unregistered, (domain) => Domains.endExtras(domain.id), { discard: true });
  yield* takeStock(Array.map(ended, Struct.get("productId")), -1);
  if (Predicate.isNotNullish(order.invoice) && order.invoice.status === "unpaid") {
    const idle = Array.filter(order.services, (service) => !isRunning(service));
    const withdrawn = new Set<string | null>(Array.map([...idle, ...order.addons], ({ id: each }) => each));
    const { items } = yield* Ledger.invoiceOf(order.invoice.id);
    const { messages } = yield* accountWording;
    // Every line about a domain belongs to this order alone: what it registers, renews or adds to one.
    const dropped = Array.filter(
      items,
      ({ domainExtraId, domainId, serviceAddonId, serviceId, standing }) =>
        standing === "billed" &&
        (Predicate.isNotNull(domainId) ||
          Predicate.isNotNull(domainExtraId) ||
          withdrawn.has(serviceId ?? serviceAddonId)),
    );
    yield* Invoices.unbill(dropped, messages.invoice.orderWithdrawn);
    yield* Renewals.resume(dropped);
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
      RAW: (order) => given(matching(search, searchable.order(order))),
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
              columns: { periodEnd: true },
              where: { kind: "domain_renew" },
              with: { domain: { columns: { id: true, name: true } } },
              orderBy: { id: "asc" },
            },
          },
        },
        promotion: { columns: { code: true } },
        services: {
          columns: { id: true, domain: true, status: true },
          with: { product: ofProduct },
          orderBy: { id: "asc" },
        },
        addons: { columns: { id: true, serviceId: true, name: true, status: true }, orderBy: { id: "asc" } },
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
    total: { amount: total, currency },
    promotion: promotion?.code ?? null,
    renewals: Array.filterMap(invoice?.items ?? [], ({ domain, periodEnd }) =>
      Predicate.isNull(domain) || Predicate.isNull(periodEnd)
        ? Result.failVoid
        : Result.succeed({ ...domain, until: periodEnd }),
    ),
    services: Array.map(services, ({ product, ...service }) => ({ ...service, product: product.name })),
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
