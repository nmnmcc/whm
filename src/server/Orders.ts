/** From a cart to services, domains and the invoice that pays for them. */
import { and, eq, exists } from "drizzle-orm";
import { Array, Effect, Option, pipe, Predicate, Redacted, Result, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { CartDomain, CartProduct, saidLast } from "#domain/Cart";
import { after as daysAfter, isRecurring } from "#domain/Cycle";
import { Refused } from "#domain/Errors";
import type { CustomerId, OrderId, ServiceId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import type {
  Attribution,
  OrderFilter,
  OrderView,
  Placement,
  StaffOrderEntry,
  StaffOrderFilter,
  StaffOrderView,
} from "#domain/Orders";
import type { PaidOrder } from "#domain/Others";
import { pageOf, size } from "#domain/Page";
import type { Registrant } from "#domain/Registrant";
import { resolve } from "#domain/Translated";
import type { DomainStatus, InvoiceStatus, ServiceStatus, Setup } from "#domain/Vocabulary";

import * as Accounts from "./Accounts.ts";
import { Actor, columns } from "./Actor.ts";
import * as Affiliates from "./Affiliates.ts";
import { isVerified } from "./Credentials.ts";
import * as CustomFields from "./CustomFields.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, matching, searchable } from "./database/Search.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer, mailStaff, provision } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Newcomers from "./Newcomers.ts";
import { Account, asked, auditAccount, first, known, Office, withAccount } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import { type PlacedRegistrant, verifyRegistrant } from "./Places.ts";
import * as Pricing from "./Pricing.ts";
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

/** Whether a service is set up once its order is accepted, if nobody says otherwise. What waits for its payment goes on waiting. */
export const isDue = (
  order: Invoiced,
  { product, status }: { readonly product: { readonly setup: Setup } | null; readonly status: ServiceStatus },
): boolean => {
  if (status !== "pending" || product === null) return false;
  return product.setup === "payment" ? isSettled(order) : product.setup !== "never";
};

/** The same for a domain, which never waits for more than its payment. */
export const isDomainDue = (order: Invoiced, { status }: { readonly status: DomainStatus }): boolean =>
  status === "pending" && isSettled(order);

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
  if (Predicate.isNull(registrant)) return yield* Ledger.refuse("registrant_required");
  const placed = yield* verifyRegistrant(registrant);
  return yield* Effect.forEach(domains, (domain, index) =>
    addDomain(ordered, domain, placed).pipe(Pricing.about(`domains.${index}`)),
  );
});

/** How an order is recorded, whoever places it. */
interface Booking extends Pick<Placement, "gateway" | "notes" | "registrant">, Pick<Ordered, "asking"> {
  readonly isPaid: boolean;
}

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
          ip: columns(actor).ip,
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

const select = Effect.fnUntraced(function* ({ before, customerId, labelId, search, status }: StaffOrderFilter) {
  const { read } = yield* Database;
  return yield* read.query.orders.findMany({
    where: {
      id: after(before),
      customerId: given(customerId),
      status: given(status),
      labelId: given(labelId),
      RAW: (order) => given(matching(search, searchable.order(order))),
    },
    columns: { id: true, number: true, status: true, total: true, placedOn: true },
    with: { customer: ofCustomer, invoice: ofInvoice, label: true },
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
  return pageOf(Array.map(found, (order) => Struct.omit(entryOf(order), ["customer", "label"])));
});

const details = Effect.fnUntraced(function* (id: OrderId, customerId?: CustomerId) {
  const { read } = yield* Database;
  const { ip, customer, invoice, label, promotion, services, total, domains, ...order } = yield* asked(
    read.query.orders.findFirst({
      where: { id, customerId: given(customerId) },
      columns: { id: true, number: true, status: true, total: true, placedOn: true, notes: true, ip: true },
      with: {
        customer: ofCustomer,
        invoice: {
          ...ofInvoice,
          with: {
            items: {
              columns: { kind: true, periodStart: true, periodEnd: true },
              where: {
                OR: [
                  { kind: "service", service: { OR: [{ orderId: { isNull: true } }, { orderId: { ne: id } }] } },
                  { kind: "domain_renew" },
                ],
              },
              with: {
                service: { columns: ofService.columns, with: ofService.with },
                domain: { columns: { id: true, name: true } },
              },
              orderBy: { id: "asc" },
            },
          },
        },
        label: true,
        promotion: { columns: { code: true } },
        services: {
          columns: {
            ...ofService.columns,
            parentId: true,
            status: true,
            quantity: true,
            serverId: true,
            username: true,
          },
          with: {
            product: { columns: { name: true, module: true, setup: true } },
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
  const { money: currency, ...owner } = customer;
  const own: OrderView = {
    ...order,
    invoice: invoice === null ? null : Struct.omit(invoice, ["items"]),
    renewals: Array.filterMap(invoice?.items ?? [], ({ domain, periodEnd }) =>
      Predicate.isNull(domain) || Predicate.isNull(periodEnd)
        ? Result.failVoid
        : Result.succeed({ ...domain, until: periodEnd }),
    ),
    renewedServices: Array.getSomes(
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
    domains: Array.map(domains, Struct.omit(["registrar"])),
  };
  const affiliate = pipe(
    services,
    Array.findFirst(({ referral }) => Predicate.isNotNullish(referral)),
    Option.flatMapNullishOr(({ referral }) => referral?.affiliate.customer),
    Option.map(Struct.omit(["money"])),
    Option.getOrNull,
  );
  const waiting = {
    services: Array.map(
      Array.filter(services, ({ status }) => status === "pending"),
      (service) => ({
        ...serviceName(service),
        ...Struct.pick(service, ["serverId", "username"]),
        isDue: isDue({ invoice }, service),
        panel: service.product?.module ?? null,
      }),
    ),
    domains: Array.map(
      Array.filter(domains, ({ status }) => status === "pending"),
      (domain) => ({
        ...Struct.pick(domain, ["id", "name", "kind", "registrar"]),
        isDue: isDomainDue({ invoice }, domain),
      }),
    ),
  };
  return { own, staff: { affiliate, customer: owner, ip, label, waiting } };
});

/** An order of the account as its customer sees it. */
export const view = Effect.fn("Orders.view")(function* (id: OrderId) {
  const { customer } = yield* Account;
  return (yield* details(id, customer.id)).own;
});

/** An order as staff see it. */
export const staffView = Effect.fn("Orders.staffView")(function* (id: OrderId) {
  const { own, staff } = yield* details(id);
  return { ...own, ...staff } satisfies StaffOrderView;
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
    yield* Affiliates.earnFrom(yield* Ledger.invoiceOf(order.invoice.id), gained);
  }
  yield* auditAccount(
    affiliate === null
      ? { _tag: "OrderNotReferred", ...reference(order) }
      : { _tag: "OrderReferred", ...reference(order), affiliate: affiliate.name },
  );
});
