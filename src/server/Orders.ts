/** From a cart to services, domains and the invoice that pays for them. */
import { and, eq, exists, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import { Array, Effect, Option, pipe, Predicate, Redacted, Result, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { CartDomain, CartProduct, saidLast } from "#domain/Cart";
import { after as daysAfter, isRecurring } from "#domain/Cycle";
import { Refused } from "#domain/Errors";
import type { CustomerId, DomainId, OrderId, ServiceId, UserId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import { visitorAt } from "#domain/Network";
import {
  type Attribution,
  type Awaited,
  type Billed,
  type OrderEntry,
  type OrderFilter,
  OrderSequence,
  type OrderView,
  type PaymentState,
  type Placement,
  type Placer,
  type RenewalOrder,
  type StaffOrderFilter,
  type StaffOrderView,
} from "#domain/Orders";
import type { PaidOrder } from "#domain/Others";
import { pageOf, size } from "#domain/Page";
import { ownRegistrant, type Registrant } from "#domain/Registrant";
import * as Tax from "#domain/Tax";
import { resolve } from "#domain/Translated";
import type { DomainStatus, InvoiceStatus, ServiceStatus, Setup } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { Actor, type ActorKind } from "./Actor.ts";
import * as Affiliates from "./Affiliates.ts";
import * as Corrections from "./Corrections.ts";
import { isVerified } from "./Credentials.ts";
import * as CustomFields from "./CustomFields.ts";
import { Database, Writer } from "./database/Database.ts";
import { ordered as inSequence } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, isFrom, matching, searchable } from "./database/Search.ts";
import * as Domains from "./Domains.ts";
import * as Failures from "./Failures.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer, mailStaff, provision } from "./Jobs.ts";
import * as Judging from "./Judging.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Newcomers from "./Newcomers.ts";
import { Account, asked, auditAccount, first, known, Office, withAccount } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import { type PlacedRegistrant, verifyRegistrant } from "./Places.ts";
import * as Pricing from "./Pricing.ts";
import * as Provisioning from "./Provisioning.ts";
import { aboutDomain, aboutService, purchasesIn, ofPurchase } from "./Purchases.ts";
import { ofCustomer, ofInvoice, ofService, serviceName } from "./Reference.ts";
import * as RegistryFields from "./RegistryFields.ts";
import * as Renewals from "./Renewals.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";
import * as Stock from "./Stock.ts";

/** What everything in an order has from it. */
interface Ordered {
  readonly record: { readonly orderId: OrderId; readonly gateway: GatewayName | null };
  /** Whether its first period counts as paid, as nothing is invoiced for it. */
  readonly isPaid: boolean;
  /** Who answers the custom fields of the products: customers have to, staff may later. */
  readonly asking: CustomFields.Asking;
}

/** An order for which no invoice was written counts as paid. */
const isSettled = ({ invoice }: { readonly invoice: { readonly status: InvoiceStatus } | null }): boolean =>
  invoice === null || invoice.status === "paid";

type Invoiced = Parameters<typeof isSettled>[0];

/** What a service waits for that is not set up yet. What is not in the catalogue is left to staff. */
const awaitedBy = (order: Invoiced, product: { readonly setup: Setup } | null): Awaited => {
  if (product === null || product.setup === "never") return "staff";
  return product.setup === "payment" && !isSettled(order) ? "payment" : "acceptance";
};

/** The same for a domain, which never waits for more than its payment. */
const domainAwaits = (order: Invoiced): Awaited => (isSettled(order) ? "acceptance" : "payment");

/** Whether a service is set up once its order is accepted, if nobody says otherwise. What waits for its payment goes on waiting. */
export const isDue = (
  order: Invoiced,
  { product, status }: { readonly product: { readonly setup: Setup } | null; readonly status: ServiceStatus },
): boolean => status === "pending" && awaitedBy(order, product) === "acceptance";

/** The same for a domain. */
export const isDomainDue = (order: Invoiced, { status }: { readonly status: DomainStatus }): boolean =>
  status === "pending" && domainAwaits(order) === "acceptance";

/** Records a service that was ordered, and gives the lines that bill it. */
const addService = Effect.fnUntraced(function* (
  { asking, isPaid, record }: Ordered,
  priced: Pricing.PricedService,
  parentId: ServiceId | null,
  { answers = {}, rootPassword }: Pick<CartProduct, (typeof saidLast)[number]> = {},
) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const vault = yield* Vault;
  const { anchorDay, cycle, lines, period, product } = priced;
  // Only a server has a root user, whose password is that of the service.
  if (rootPassword !== undefined && product.kind !== "server") {
    return yield* new Refused({ rule: "field_unknown", part: "rootPassword" });
  }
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
          password: rootPassword === undefined ? null : yield* vault.seal("service", rootPassword),
          registeredOn: today,
          ...billed,
        })
        .returning({ id: tables.services.id }),
    ),
  );
  yield* CustomFields.answer({ _tag: "Service", serviceId: id, productId: product.id }, answers, asking);
  return { id, parentId, product, lines: Array.map(lines, (line): Invoices.Line => ({ ...line, serviceId: id })) };
});

/** Records the services that an entry of a cart comes to, each with its add-ons. */
const addItem = Effect.fnUntraced(function* (ordered: Ordered, item: Pricing.PricedItem) {
  const services = yield* Effect.forEach(Array.replicate(item, item.services), () =>
    Effect.gen(function* () {
      const service = yield* addService(ordered, item, item.parentId, item);
      // The fields of add-ons are for staff, who fill them in later.
      const addons = yield* Effect.forEach(item.addons, (addon) => addService(ordered, addon, service.id));
      return [service, ...addons];
    }),
  );
  return Array.flatten(services);
});

/** Makes sure that what is set up under a domain has one. No price depends on it, so a cart may lack it until now. */
const areNamed = (items: ReadonlyArray<Pricing.PricedItem>) =>
  Effect.forEach(
    items,
    ({ domain, parentId, product }, index) =>
      product.requireDomain && Predicate.isNull(parentId) && Predicate.isNull(domain)
        ? Ledger.refuse("domain_required").pipe(Pricing.about(`products.${index}`))
        : Effect.void,
    { discard: true },
  );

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
  registrant: PlacedRegistrant,
) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { item, tld, extras, firstAmount, premium, recurringAmount, period, line } = priced;
  const { registrar, tld: extension } = tld;
  const { values } = yield* RegistryFields.answeredAt({ registrar, extension }, {}, item.answers ?? {});
  const { id } = yield* known(
    first(
      writer
        .insert(tables.domains)
        .values({
          ...record,
          customerId: customer.id,
          name: item.name,
          registrar,
          kind: item.kind,
          years: item.years,
          firstAmount,
          recurringAmount,
          registeredOn: period.start,
          nextDue: isPaid ? period.end : period.start,
          nextInvoice: period.end,
          authCode: yield* sealed(item),
          premium,
          registrant,
          registryValues: values,
          nameservers: item.nameservers,
          language: item.language,
        })
        .returning({ id: tables.domains.id }),
    ),
  );
  const extraLines = yield* Effect.forEach(extras, (extra) =>
    Effect.map(Domains.addExtra(id, extra), (domainExtraId) => ({ ...extra.line, domainExtraId })),
  );
  return { id, lines: [{ ...line, domainId: id }, ...extraLines] satisfies ReadonlyArray<Invoices.Line> };
});

const addDomains = Effect.fnUntraced(function* (
  ordered: Ordered,
  domains: ReadonlyArray<Pricing.PricedDomain>,
  registrant: Registrant | null,
) {
  if (domains.length === 0) return [];
  const { customer } = yield* Account;
  // Most domains are for whoever has the account, unless that does not say enough for a registry.
  const whom = Option.orElse(Option.fromNullOr(registrant), () => ownRegistrant(customer));
  if (Option.isNone(whom)) return yield* Ledger.refuse("registrant_required");
  const placed = yield* verifyRegistrant(whom.value);
  return yield* Effect.forEach(domains, (domain, index) =>
    addDomain(ordered, domain, placed).pipe(Pricing.about(`domains.${index}`)),
  );
});

/** How an order is recorded, whoever places it. */
interface Booking extends Pick<Placement, "gateway" | "notes" | "registrant">, Pick<Ordered, "asking"> {
  readonly isPaid: boolean;
}

/** Who places an order, and from where if it is not staff, whose address says nothing of the customer. */
const placedBy = (actor: ActorKind) => {
  if (actor._tag === "Admin") return { adminId: actor.id };
  return actor._tag === "User" ? { userId: actor.id, ip: Option.getOrNull(visitorAt(actor.ip)) } : {};
};

/** Records what comes of a cart that is priced: services and domains that wait to be set up, and the lines for them. */
export const book = Effect.fn("Orders.book")(function* (
  { domains, products, promotion, renewals, renewedServices, totals }: Renewals.PricedCart,
  { asking, gateway, isPaid, notes, registrant }: Booking,
) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  if (customer.status === "closed") return yield* Ledger.refuse("account_closed");
  yield* areNamed(products);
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
          ...placedBy(actor),
          notes,
          toTell: settings.statistics !== null,
        })
        .returning(),
    ),
  );
  // Whoever orders is there again.
  if (customer.status === "inactive") yield* Accounts.mark("active");
  const ordered: Ordered = { record: { orderId: order.id, gateway }, isPaid, asking };
  const services = Array.flatten(yield* Effect.forEach(products, (item) => addItem(ordered, item)));
  const registered = yield* addDomains(ordered, domains, registrant);
  yield* Renewals.prepare({ renewals, renewedServices });
  yield* auditAccount({ _tag: "OrderPlaced", orderId: order.id, order: order.number });
  if (!(yield* Newcomers.awaitsStaff(order.id))) {
    yield* Effect.forEach(
      Array.filter(services, ({ product }) => product.setup === "order"),
      ({ id }) => provision(id, "create"),
      { discard: true },
    );
  }
  return {
    order,
    services,
    domains: Array.map(registered, Struct.get("id")),
    lines: [
      ...Array.flatMap(services, Struct.get("lines")),
      ...Array.flatMap(registered, Struct.get("lines")),
      ...Array.flatMap(renewals, Struct.get("lines")),
      ...Array.map(renewedServices, Struct.get("line")),
    ],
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
  if (gateway !== null && !Array.contains(yield* Payments.orderable, gateway)) {
    return yield* Ledger.refuse("gateway_disabled");
  }
  if (actor._tag === "User" && settings.verifyEmail && !(yield* isVerified(actor.id))) {
    return yield* Ledger.refuse("email_not_verified");
  }
  if (Predicate.isNotNull(cart.promotion)) yield* Pricing.lockPromotion(cart.promotion);
  const priced = yield* Renewals.cart(cart, yield* Pricing.buyerOf(customer));
  const { total } = priced.totals;
  if (placement.total !== undefined && placement.total !== total) return yield* Ledger.refuse("price_changed");
  const { lines, order, services } = yield* book(priced, { ...placement, isPaid: false, asking: "first" });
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
    due: CalendarDate.addDays(today, settings.firstInvoiceDays),
    orderId: order.id,
    // It takes the place of a bill that would have been charged.
    owed:
      priced.products.length + priced.domains.length + priced.renewedServices.length === 0 &&
      Array.every(priced.renewals, ({ domain }) => domain.autoRenew),
    gateway: gateway ?? undefined,
    announce: settings.mailFirstInvoice,
  });
  return { order, invoice };
});

/** Orders what a customer renews where it stands. */
export const renew = ({ renewals, renewedServices, ...agreed }: RenewalOrder) =>
  place({
    cart: { products: [], domains: [], renewals, renewedServices, promotion: null },
    registrant: null,
    gateway: null,
    notes: "",
    referrer: null,
    ...agreed,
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
    with: { product: { columns: { id: true, slug: true, name: true, kind: true } } },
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
      // What staff gave without a product of the catalog is no item of the store.
      ...Array.filterMap(services, ({ firstAmount, orderId, product }) =>
        orderId === id && product !== null
          ? Result.succeed({
              id: product.slug ?? product.id,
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

/** An order of the account, with what came of it. */
export const find = (id: OrderId) =>
  Effect.gen(function* () {
    const { read } = yield* Database;
    const { customer } = yield* Account;
    return yield* read.query.orders.findFirst({
      where: { id, customerId: customer.id },
      with: {
        invoice: { columns: { id: true, status: true } },
        services: {
          columns: { id: true, parentId: true, status: true, terminatedOn: true },
          with: {
            product: { columns: { module: true, setup: true } },
            parent: { columns: { id: true, status: true } },
          },
        },
        domains: {
          columns: { id: true, kind: true, status: true },
          with: { tld: { columns: { acceptanceRequired: true } } },
        },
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

export const reference = ({ id, number }: { readonly id: OrderId; readonly number: string }) => ({
  orderId: id,
  order: number,
});

export type Found = NonNullable<Effect.Success<ReturnType<typeof find>>>;

/** The orders of the account, the newest first. */
export const list = Effect.fn("Orders.list")(function* ({ before, status }: OrderFilter) {
  const { read } = yield* Database;
  const { currency, customer } = yield* Account;
  const found = yield* read.query.orders.findMany({
    where: { id: after(before), customerId: customer.id, status: given(status) },
    columns: { id: true, number: true, status: true, total: true, placedOn: true },
    with: {
      invoice: { ...ofInvoice, with: { items: ofPurchase } },
      services: { ...ofService, where: { parentId: { isNull: true } }, orderBy: { id: "asc" } },
      domains: { columns: { id: true, name: true }, orderBy: { id: "asc" } },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  const money = Struct.pick(currency, ["code", "decimals"]);
  return pageOf(
    Array.map(found, ({ domains, invoice, services, total: amount, ...order }): OrderEntry => ({
      ...order,
      invoice: invoice === null ? null : Struct.omit(invoice, ["items"]),
      total: { amount, currency: money },
      // What an order renews is only on its invoice.
      about: purchasesIn(invoice?.items ?? [], [
        ...Array.map(services, aboutService),
        ...Array.map(domains, aboutDomain),
      ]),
    })),
  );
});

/** Who placed an order, as far as they are still known. */
const placerOf = (
  admin: { readonly name: string } | null,
  user: { readonly id: UserId; readonly name: string } | null,
  ownerId: UserId | null,
): Placer | null => {
  if (admin !== null) return { as: "staff", name: admin.name };
  return user === null ? null : { as: user.id === ownerId ? "owner" : "contact", name: user.name };
};

/** What the invoice of an order has to be, for each answer to whether it is paid. */
const paying: Readonly<Record<PaymentState, SQL | undefined>> = {
  paid: eq(tables.invoices.status, "paid"),
  unpaid: inArray(tables.invoices.status, ["draft", "unpaid"]),
  none: or(isNull(tables.invoices.id), inArray(tables.invoices.status, ["cancelled", "refunded"])),
};

/** Finds orders by their number, their customer, or a domain in them. */
const mentioning = Effect.fnUntraced(function* (search: string) {
  const { read } = yield* Database;
  const { customers, domains, orders, services } = tables;
  return or(
    matching(search, searchable.order(orders)),
    inArray(
      orders.customerId,
      read
        .select({ id: customers.id })
        .from(customers)
        .where(matching(search, searchable.customer(customers))),
    ),
    inArray(
      orders.id,
      read
        .select({ id: services.orderId })
        .from(services)
        .where(matching(search, searchable.service(services))),
    ),
    inArray(
      orders.id,
      read
        .select({ id: domains.orderId })
        .from(domains)
        .where(matching(search, searchable.domain(domains))),
    ),
  );
});

/** The orders that match, in the order that staff ask for. */
export const staffList = Effect.fn("Orders.staffList")(function* (filter: StaffOrderFilter) {
  const { read } = yield* Database;
  const { customerId, labelId, network, payment, promotionId, search, status } = filter;
  const { admins, currencies, customerGroups, customers, invoices, orderLabels, orders, users } = tables;
  const sequence = inSequence(OrderSequence, filter, orders.id, {
    customer: customers.name,
    // Amounts of several currencies are compared by what they are worth in the one of the operator.
    total: sql`${orders.total} / 10 ^ ${currencies.decimals} / ${currencies.rate}`,
    placed: null,
  });
  const found = yield* read
    .select({
      id: orders.id,
      number: orders.number,
      status: orders.status,
      placedOn: orders.placedOn,
      total: orders.total,
      currency: { code: currencies.code, decimals: currencies.decimals },
      customer: { id: customers.id, name: customers.name },
      ownerId: customers.ownerId,
      group: { name: customerGroups.name, hue: customerGroups.hue },
      invoice: { id: invoices.id, number: invoices.number, status: invoices.status },
      gateway: invoices.gateway,
      label: orderLabels,
      admin: { name: admins.name },
      user: { id: users.id, name: users.name },
      place: sequence.place,
    })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .leftJoin(invoices, eq(invoices.id, orders.invoiceId))
    .leftJoin(orderLabels, eq(orderLabels.id, orders.labelId))
    .leftJoin(admins, eq(admins.id, orders.adminId))
    .leftJoin(users, eq(users.id, orders.userId))
    .where(
      and(
        sequence.where,
        status === undefined ? undefined : eq(orders.status, status),
        customerId === undefined ? undefined : eq(orders.customerId, customerId),
        labelId === undefined ? undefined : eq(orders.labelId, labelId),
        promotionId === undefined ? undefined : eq(orders.promotionId, promotionId),
        payment === undefined ? undefined : paying[payment],
        network === undefined ? undefined : isFrom(orders.ip, network),
        search === undefined ? undefined : yield* mentioning(search),
      ),
    )
    .orderBy(...sequence.orderBy)
    .limit(size + 1);
  return sequence.partOf(
    Array.map(found, ({ admin, currency, customer, group, ownerId, total: amount, user, ...order }) => ({
      ...order,
      customer: { ...customer, group },
      total: { amount, currency },
      placedBy: placerOf(admin, user, ownerId),
    })),
  );
});

/** The invoice of an order with all that it says of the taxes and the lines. */
const ofBill = {
  columns: {
    ...ofInvoice.columns,
    gateway: true,
    reverseCharge: true,
    tax1Name: true,
    tax1Rate: true,
    tax2Name: true,
    tax2Rate: true,
    taxCompound: true,
    taxInclusive: true,
    taxPerLine: true,
  },
  with: {
    items: {
      columns: { kind: true, amount: true, taxable: true, periodStart: true, periodEnd: true },
      // What a debit note added is about something else.
      where: { correctionId: { isNull: true } },
      with: {
        service: { columns: { ...ofService.columns, orderId: true }, with: ofService.with },
        domain: { columns: { id: true, name: true } },
        domainExtra: { columns: { domainId: true } },
      },
      orderBy: { id: "asc" },
    },
  },
} as const;

const details = Effect.fnUntraced(function* (id: OrderId, customerId?: CustomerId) {
  const { read } = yield* Database;
  return yield* asked(
    read.query.orders.findFirst({
      where: { id, customerId: given(customerId) },
      columns: {
        id: true,
        number: true,
        status: true,
        total: true,
        placedOn: true,
        notes: true,
        ip: true,
        createdAt: true,
      },
      with: {
        customer: {
          ...ofCustomer,
          columns: { ...ofCustomer.columns, address: true, createdAt: true, email: true, ownerId: true },
        },
        admin: { columns: { name: true } },
        user: { columns: { id: true, name: true } },
        invoice: ofBill,
        label: true,
        promotion: { columns: { code: true, discount: true } },
        services: {
          columns: {
            ...ofService.columns,
            parentId: true,
            status: true,
            quantity: true,
            cycle: true,
            username: true,
          },
          with: {
            product: { columns: { name: true, module: true, serverGroup: true, setup: true } },
            server: { columns: { id: true, name: true } },
            parent: { columns: { serverId: true } },
            referral: { columns: {}, with: { affiliate: { columns: {}, with: { customer: ofCustomer } } } },
          },
          orderBy: { id: "asc" },
        },
        domains: {
          columns: { id: true, name: true, kind: true, years: true, status: true, registrar: true },
          orderBy: { id: "asc" },
        },
      },
    }),
  );
});
type Details = Effect.Success<ReturnType<typeof details>>;

/** The order as its customer sees it. */
const ownView = ({
  customer,
  domains,
  id,
  invoice,
  notes,
  number,
  placedOn,
  promotion,
  services,
  status,
  total,
}: Details) => {
  const items = invoice?.items ?? [];
  return {
    id,
    number,
    status,
    placedOn,
    notes,
    total: { amount: total, currency: customer.money },
    invoice: invoice === null ? null : Struct.pick(invoice, ["id", "number", "status"]),
    promotion: promotion?.code ?? null,
    renewals: Array.filterMap(items, ({ domain, kind, periodEnd }) =>
      kind !== "domain_renew" || Predicate.isNull(domain) || Predicate.isNull(periodEnd)
        ? Result.failVoid
        : Result.succeed({ ...domain, until: periodEnd }),
    ),
    renewedServices: Array.filterMap(items, ({ kind, periodEnd: end, periodStart: start, service }) =>
      kind !== "service" ||
      Predicate.isNull(service) ||
      service.orderId === id ||
      Predicate.isNull(start) ||
      Predicate.isNull(end)
        ? Result.failVoid
        : Result.succeed({ ...serviceName(service), period: { start, end } }),
    ),
    services: Array.map(services, (service) => ({
      ...serviceName(service),
      ...Struct.pick(service, ["parentId", "status", "quantity"]),
    })),
    domains: Array.map(domains, Struct.omit(["registrar"])),
  } satisfies OrderView;
};

/** An order of the account as its customer sees it. */
export const view = Effect.fn("Orders.view")(function* (id: OrderId) {
  const { customer } = yield* Account;
  return ownView(yield* details(id, customer.id));
});

/**
 * What the invoice of an order says of each service and domain on it. The extras of a domain are with the domain, and
 * the fees for setting something up with their service.
 */
const bills = ({ customer: { money: currency }, invoice }: Details) => {
  if (invoice === null) return () => null;
  const policy = Corrections.policyOf(invoice);
  const taxes = Tax.byLine(policy, invoice.items);
  const lines = Array.map(Array.zip(invoice.items, taxes), ([{ domain, domainExtra, service, ...item }, tax]) => ({
    ...item,
    tax,
    about: service?.id ?? domain?.id ?? domainExtra?.domainId,
  }));
  const money = (amount: Amount.Amount) => ({ amount, currency });
  return (id: DomainId | ServiceId): Billed | null => {
    const own = Array.filter(lines, ({ about }) => about === id);
    if (Array.isReadonlyArrayEmpty(own)) return null;
    const sumOf = (some: typeof own) => Amount.sumAll(Array.map(some, Struct.get("amount")));
    const [taken, charged] = Array.partition(own, (line) =>
      line.kind === "promo" ? Result.succeed(line) : Result.fail(line),
    );
    const tax = Amount.sumAll(Array.map(own, Struct.get("tax")));
    return {
      period: Option.getOrNull(
        Array.findFirst(own, ({ periodEnd: end, periodStart: start }) =>
          Predicate.isNull(start) || Predicate.isNull(end) ? Option.none() : Option.some({ start, end }),
        ),
      ),
      price: money(sumOf(charged)),
      discount: money(Amount.negate(sumOf(taken))),
      tax: money(tax),
      total: money(policy.inclusive ? sumOf(own) : Amount.sum(sumOf(own), tax)),
    };
  };
};

const isPending = ({ status }: { readonly status: DomainStatus | ServiceStatus }) => status === "pending";

/** An order as staff see it. */
export const staffView = Effect.fn("Orders.staffView")(function* (id: OrderId) {
  const order = yield* details(id);
  const { admin, customer, domains, invoice, ip, label, promotion, services, user } = order;
  const own = ownView(order);
  const billOf = bills(order);
  const billed = <A extends { readonly id: DomainId | ServiceId }>(all: ReadonlyArray<A>) =>
    Array.map(all, (one) => ({ ...one, billed: billOf(one.id) }));
  return {
    ...own,
    promotion,
    label,
    customer: Struct.pick(customer, ["id", "name", "group"]),
    email: customer.email,
    gateway: invoice?.gateway ?? null,
    placedBy: placerOf(admin, user, customer.ownerId),
    ip,
    services: billed(
      Array.map(services, (service) => ({
        ...serviceName(service),
        ...Struct.pick(service, ["parentId", "status", "quantity", "cycle"]),
      })),
    ),
    domains: billed(own.domains),
    renewals: billed(own.renewals),
    renewedServices: billed(own.renewedServices),
    affiliate: pipe(
      services,
      Array.findFirst(({ referral }) => Predicate.isNotNullish(referral)),
      Option.flatMapNullishOr(({ referral }) => referral?.affiliate.customer),
      Option.map(Struct.omit(["money"])),
      Option.getOrNull,
    ),
    signals: yield* Judging.signalsOf(order),
    failures: yield* Failures.about([
      ...Array.map(services, Struct.get("id")),
      ...Array.map(domains, Struct.get("id")),
    ]),
    waiting: {
      services: yield* Effect.forEach(Array.filter(services, isPending), (service) => {
        const { parent, product, server } = service;
        const panel = product?.module ?? null;
        return Effect.map(
          Predicate.isNull(product) || Predicate.isNull(panel)
            ? Effect.succeedNone
            : Provisioning.nextServer(panel, product.serverGroup, parent?.serverId ?? null),
          (next) => ({
            ...serviceName(service),
            server,
            username: service.username,
            waitsFor: awaitedBy({ invoice }, product),
            panel,
            next: Option.getOrNull(Option.map(next, Struct.pick(["id", "name"]))),
          }),
        );
      }),
      domains: Array.map(Array.filter(domains, isPending), (domain) => ({
        ...Struct.pick(domain, ["id", "name", "kind", "registrar"]),
        waitsFor: domainAwaits({ invoice }),
      })),
    },
  } satisfies StaffOrderView;
});

/** Says which customer has brought an order as an affiliate, or that nobody has. */
export const attribute = Effect.fn("Orders.attribute")(function* (
  id: OrderId,
  { customerId }: typeof Attribution.Type,
) {
  const order = yield* asked(find(id));
  const affiliate = Predicate.isNull(customerId) ? null : yield* Affiliates.asAffiliate(customerId);
  // An add-on earns nothing by itself.
  const services = Array.filter(order.services, ({ parentId }) => parentId === null);
  const gained = yield* Affiliates.attribute(Array.map(services, Struct.get("id")), affiliate?.id ?? null);
  if (Predicate.isNotNullish(order.invoice) && order.invoice.status === "paid") {
    const invoice = yield* Ledger.invoiceOf(order.invoice.id);
    yield* Effect.forEach(gained, (service) => Affiliates.earn(invoice, service), { discard: true });
  }
  yield* auditAccount(
    affiliate === null
      ? { _tag: "OrderNotReferred", ...reference(order) }
      : { _tag: "OrderReferred", ...reference(order), affiliate: affiliate.name },
  );
});
