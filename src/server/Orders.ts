/** From a cart to services, domains and the invoice that pays for them. */
import { and, desc, eq, exists, inArray, isNull, or, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { Array, Effect, Equal, Option, pipe, Predicate, Redacted, Result, String, Struct } from "effect";

import type { CustomerSession } from "#domain/Access";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { CartDomain, CartProduct, saidLast } from "#domain/Cart";
import { type Cycle, after as daysAfter, isRecurring } from "#domain/Cycle";
import { Refused } from "#domain/Errors";
import type { Hold } from "#domain/Hold";
import { type CustomerId, DomainId, type OrderId, ServiceId, type UserId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import {
  type Attribution,
  type Awaited,
  type Billed,
  OrderColumn,
  OrderContent,
  type OrderEntry,
  type OrderFilter,
  type OrderNotes,
  type OrderPart,
  type OrderSelection,
  OrderSequence,
  type OrderSummary,
  type OrderView,
  type PaymentState,
  type Placement,
  type Placer,
  type RenewalOrder,
  type StaffOrderFilter,
  type StaffOrderView,
  statusesIn,
} from "#domain/Orders";
import type { PaidOrder } from "#domain/Others";
import { pageOf, size } from "#domain/Page";
import { givenUpOn } from "#domain/Pursuit";
import { ownRegistrant, type Registrant } from "#domain/Registrant";
import type { Cell } from "#domain/Reports";
import * as Tax from "#domain/Tax";
import { resolve, type Translated } from "#domain/Translated";
import type {
  DomainStatus,
  InvoiceStatus,
  OrderStatus,
  OwnOrderStatus,
  ServiceStatus,
  Setup,
} from "#domain/Vocabulary";
import { contentsName } from "#localization/Ordered";
import { placesName } from "#localization/Purchases";

import { Actor } from "./Actor.ts";
import * as Affiliates from "./Affiliates.ts";
import * as Corrections from "./Corrections.ts";
import { isVerified } from "./Credentials.ts";
import * as CustomFields from "./CustomFields.ts";
import { Database, Writer } from "./database/Database.ts";
import { ordered as inSequence } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { after, folded, given, isFrom, matching, searchable } from "./database/Search.ts";
import * as Domains from "./Domains.ts";
import * as Failures from "./Failures.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer, mailStaff, provision } from "./Jobs.ts";
import * as Judging from "./Judging.ts";
import * as Ledger from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Newcomers from "./Newcomers.ts";
import { Account, asked, auditAccount, first, known, Office, withAccount } from "./Operation.ts";
import * as Ordering from "./Ordering.ts";
import * as OwnFiles from "./OwnFiles.ts";
import * as Payments from "./Payments.ts";
import { type PlacedRegistrant, verifyRegistrant } from "./Places.ts";
import * as Pricing from "./Pricing.ts";
import * as Provisioning from "./Provisioning.ts";
import { aboutDomain, aboutService, ofOwnDomain, ofOwnService, ofPurchase, purchasesIn } from "./Purchases.ts";
import { itemName, ofCustomer, ofInvoice, ofProduct, ofService, serviceName } from "./Reference.ts";
import * as RegistryFields from "./RegistryFields.ts";
import * as Renewals from "./Renewals.ts";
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

/** Records what comes of a cart that is priced: services and domains that wait to be set up, and the lines for them. */
export const book = Effect.fn("Orders.book")(function* (
  { domains, products, promotion, renewals, renewedServices, totals }: Renewals.PricedCart,
  { asking, gateway, isPaid, notes, registrant }: Booking,
) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  if (customer.status === "closed") return yield* Ledger.refuse("account_closed");
  yield* areNamed(products);
  yield* Stock.take(countedIn(products));
  const order = yield* Ordering.enter({
    total: totals.total,
    promotionId: promotion?.id ?? null,
    notes,
    toTell: settings.statistics !== null,
  });
  const ordered: Ordered = { record: { orderId: order.id, gateway }, isPaid, asking };
  const services = Array.flatten(yield* Effect.forEach(products, (item) => addItem(ordered, item)));
  const registered = yield* addDomains(ordered, domains, registrant);
  yield* Renewals.prepare({ renewals, renewedServices });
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
        invoice: { columns: { id: true, status: true, hold: true } },
        upgrade: { columns: { appliedOn: true } },
        services: {
          columns: { id: true, parentId: true, status: true, terminatedOn: true },
          with: {
            product: { columns: { module: true, setup: true } },
            parent: { columns: { id: true, status: true } },
          },
        },
        domains: {
          columns: { id: true, kind: true, status: true, orderedFrom: true },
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

/** The names that something has in every language. */
const named = (translated: SQLWrapper) => folded(sql`jsonb_path_query_array(${translated}, '$.*')::text`);

/** Orders with something in them, whether that is new, changed or renewed. */
const having = <Service, Domain>(service: Service, domain: Domain) => [
  { services: service },
  { domains: domain },
  { upgrade: { service } },
  { invoice: { items: { OR: [{ service }, { domain }] } } },
];

/** What a list reads of what an order changes. */
const ofChange = {
  columns: { cycle: true, quantity: true, previousCycle: true, previousQuantity: true, appliedOn: true },
  with: { product: ofProduct, previousProduct: ofProduct, service: ofOwnService },
} as const;

const changeFrom = ({
  cycle,
  previousCycle,
  previousProduct,
  previousQuantity,
  product,
  quantity,
}: {
  readonly cycle: Cycle;
  readonly previousCycle: Cycle;
  readonly previousProduct: { readonly name: Translated };
  readonly previousQuantity: number;
  readonly product: { readonly name: Translated };
  readonly quantity: number;
}) => ({
  from: { product: previousProduct.name, cycle: previousCycle, quantity: previousQuantity },
  to: { product: product.name, cycle, quantity },
});

/** Nobody is told what they were suspected of. */
const toldStatus = ({ status }: { readonly status: OrderStatus }): OwnOrderStatus =>
  status === "fraud" ? "cancelled" : status;

/** Whether a service or a domain still belongs to a customer, as it can have been given to somebody else since. */
const isOf =
  (customerId: CustomerId) =>
  <A extends { readonly customerId: CustomerId }>(one: A | null): one is A =>
    one?.customerId === customerId;

/** How many of the different things in an order a list names. */
const mentioned = 3;

/** The orders of the account that are asked for, the newest first: so many of them at most, or all. */
const select = Effect.fnUntraced(function* (
  { about, from, part, search = "", until }: OrderSelection,
  before?: OrderId,
  limit?: number,
) {
  const { read } = yield* Database;
  const { currency, customer } = yield* Account;
  const isOwn = isOf(customer.id);
  const isNamed = { RAW: ({ name }: typeof tables.products) => given(matching(search, named(name))) };
  const found = yield* read.query.orders.findMany({
    where: {
      customerId: customer.id,
      id: after(before),
      status: given(part === undefined ? undefined : { in: [...statusesIn[part]] }),
      placedOn: { gte: given(from), lte: given(until) },
      OR: given(
        String.isEmpty(search)
          ? undefined
          : [
              { RAW: (order: typeof tables.orders) => given(matching(search, searchable.order(order))) },
              { upgrade: { OR: [{ product: isNamed }, { previousProduct: isNamed }] } },
              ...having(
                {
                  OR: [
                    { RAW: (service: typeof tables.services) => given(matching(search, searchable.service(service))) },
                    {
                      RAW: ({ custom }: typeof tables.services) =>
                        given(matching(search, named(sql`${custom} -> 'name'`))),
                    },
                    { product: isNamed },
                  ],
                },
                { RAW: (domain: typeof tables.domains) => given(matching(search, searchable.domain(domain))) },
              ),
            ],
      ),
      AND: given(
        about === undefined ? undefined : [{ OR: having({ id: ServiceId.make(about) }, { id: DomainId.make(about) }) }],
      ),
    },
    columns: { id: true, number: true, status: true, total: true, placedOn: true },
    with: {
      invoice: {
        ...ofInvoice,
        with: { items: { ...ofPurchase, columns: { ...ofPurchase.columns, kind: true } } },
      },
      services: { ...ofService, columns: { ...ofService.columns, quantity: true }, orderBy: { id: "asc" } },
      domains: { columns: { id: true, name: true, kind: true, years: true }, orderBy: { id: "asc" } },
      upgrade: ofChange,
    },
    orderBy: { id: "desc" },
    ...(limit === undefined ? {} : { limit }),
  });
  const money = Struct.pick(currency, ["code", "decimals"]);
  return Array.map(found, ({ domains, invoice, services, total: amount, upgrade: change, ...order }): OrderEntry => {
    const upgrade = change !== null && isOwn(change.service) ? change : null;
    const own = new Set<DomainId | ServiceId>(Array.map([...services, ...domains], Struct.get("id")));
    const lines = invoice?.items ?? [];
    const contents = Array.dedupeWith(
      [
        ...Array.map(services, (service): OrderContent => ({
          _tag: "Service",
          product: itemName(service),
          quantity: service.quantity,
        })),
        ...Array.map(domains, ({ kind, years }): OrderContent => ({ _tag: "Domain", kind, years })),
        ...(upgrade === null ? [] : [OrderContent.cases.Change.make(changeFrom(upgrade))]),
        // What an order renews is only on its invoice.
        ...Array.flatMap(lines, ({ domain, kind, service }): ReadonlyArray<OrderContent> => {
          if (kind === "domain_renew" && isOwn(domain)) return [{ _tag: "DomainRenewal" }];
          return kind === "service" && isOwn(service) && !own.has(service.id)
            ? [{ _tag: "ServiceRenewal", product: itemName(service) }]
            : [];
        }),
      ],
      Equal.equals,
    );
    return {
      ...order,
      status: toldStatus(order),
      invoice: invoice === null ? null : Struct.omit(invoice, ["items"]),
      total: { amount, currency: money },
      contents: { first: Array.take(contents, mentioned), count: contents.length },
      about: purchasesIn(customer.id, lines, [
        ...Array.map(services, aboutService),
        ...Array.map(domains, aboutDomain),
        ...(upgrade === null ? [] : [aboutService(upgrade.service)]),
      ]),
    };
  });
});

/** The orders of the account, the newest first. */
export const list = Effect.fn("Orders.list")(({ before, ...selection }: OrderFilter) =>
  Effect.map(select(selection, before, size + 1), pageOf),
);

/** How many orders the account has, and what they can be for. */
export const summary = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { orders } = tables;
  const count = (part: OrderPart) =>
    read.$count(orders, and(eq(orders.customerId, customer.id), inArray(orders.status, [...statusesIn[part]])));
  const parts = yield* Effect.all({ open: count("open"), done: count("done"), withdrawn: count("withdrawn") });
  const services = yield* read.query.services.findMany({
    ...ofService,
    where: { customerId: customer.id, parentId: { isNull: true } },
    orderBy: { id: "asc" },
  });
  const domains = yield* read.query.domains.findMany({
    where: { customerId: customer.id },
    columns: { id: true, name: true },
    orderBy: { id: "asc" },
  });
  return {
    all: parts.open + parts.done + parts.withdrawn,
    parts,
    products: [...Array.map(services, aboutService), ...Array.map(domains, aboutDomain)],
  } satisfies OrderSummary;
}).pipe(Effect.withSpan("Orders.summary"));

const text = (value: string): Cell => ({ _tag: "Text", value });

/** The list as a file for a spreadsheet, all of it at once. */
export const file = Effect.fn("Orders.file")(function* (session: CustomerSession, selection: OrderSelection) {
  const found = yield* select(selection);
  return yield* OwnFiles.table(session, "orders", OrderColumn.literals, (wording) =>
    Array.map(found, (entry) => ({
      order: text(entry.number),
      contents: text(contentsName(wording, entry.contents)),
      product: text(placesName(wording, entry.about)),
      orderedOn: { _tag: "Day", value: entry.placedOn },
      status: text(wording.messages.vocabulary.ownOrderStatus[entry.status]),
      invoice: text(entry.invoice?.number ?? ""),
      amount: { _tag: "Money", value: entry.total },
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

type StaffOrderSelection = Omit<StaffOrderFilter, "before" | "order">;

/** What a filter asks of orders and their invoices. */
const meant = Effect.fnUntraced(function* (filter: StaffOrderSelection) {
  const { customerId, labelId, network, payment, promotionId, search, status } = filter;
  const { orders } = tables;
  return and(
    status === undefined ? undefined : eq(orders.status, status),
    customerId === undefined ? undefined : eq(orders.customerId, customerId),
    labelId === undefined ? undefined : eq(orders.labelId, labelId),
    promotionId === undefined ? undefined : eq(orders.promotionId, promotionId),
    payment === undefined ? undefined : paying[payment],
    network === undefined ? undefined : isFrom(orders.ip, network),
    search === undefined ? undefined : yield* mentioning(search),
  );
});

/** The IDs of the orders that match, those of the latest first. */
export const idsOf = Effect.fn("Orders.idsOf")(function* (filter: StaffOrderSelection, most: number) {
  const { read } = yield* Database;
  const { invoices, orders } = tables;
  return yield* read
    .select({ id: orders.id })
    .from(orders)
    .leftJoin(invoices, eq(invoices.id, orders.invoiceId))
    .where(yield* meant(filter))
    .orderBy(desc(orders.id))
    .limit(most);
});

/** The orders that match, in the order that staff ask for. */
export const staffList = Effect.fn("Orders.staffList")(function* (filter: StaffOrderFilter) {
  const { read } = yield* Database;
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
    .where(and(sequence.where, yield* meant(filter)))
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
    dueOn: true,
    hold: true,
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
        service: { ...ofOwnService, columns: { ...ofOwnService.columns, orderId: true } },
        domain: ofOwnDomain,
        domainExtra: { columns: { domainId: true } },
        upgrade: { columns: { serviceId: true } },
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
          columns: {
            id: true,
            name: true,
            kind: true,
            years: true,
            status: true,
            registrar: true,
            orderedFrom: true,
          },
          orderBy: { id: "asc" },
        },
        upgrade: ofChange,
      },
    }),
  );
});
type Details = Effect.Success<ReturnType<typeof details>>;

/**
 * What the invoice of an order says of each service and domain on it. The extras of a domain are with the domain, and
 * the fees for setting something up with their service.
 */
const bills = ({ customer: { money: currency }, invoice }: Details) => {
  if (invoice === null) return () => null;
  const policy = Corrections.policyOf(invoice);
  const taxes = Tax.byLine(policy, invoice.items);
  const lines = Array.map(
    Array.zip(invoice.items, taxes),
    ([{ domain, domainExtra, service, upgrade, ...item }, tax]) => ({
      ...item,
      tax,
      about: service?.id ?? upgrade?.serviceId ?? domain?.id ?? domainExtra?.domainId,
    }),
  );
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

/**
 * Whether nothing of an order is paid, runs or is on its way. Only then can its customer cancel it, and only then does
 * it end by itself if nobody pays.
 */
export const isUntouched = ({
  domains,
  invoice,
  services,
  status,
}: {
  readonly status: OrderStatus;
  readonly invoice: { readonly status: InvoiceStatus; readonly hold: Hold | null } | null;
  readonly services: ReadonlyArray<{ readonly status: ServiceStatus }>;
  readonly domains: ReadonlyArray<{ readonly status: DomainStatus; readonly orderedFrom: string | null }>;
}): boolean =>
  status === "pending" &&
  invoice?.status === "unpaid" &&
  invoice.hold === null &&
  Array.every(services, isPending) &&
  Array.every(domains, (domain) => isPending(domain) && domain.orderedFrom === null);

/** An order with what came of it, and what its invoice says of each thing in it. */
const told = (order: Details) => {
  const { customer, domains, id, invoice, notes, number, placedOn, services, total, upgrade } = order;
  const items = invoice?.items ?? [];
  const billOf = bills(order);
  const isOwn = isOf(customer.id);
  const billed = <A extends { readonly id: DomainId | ServiceId }>(one: A) => ({ ...one, billed: billOf(one.id) });
  return {
    id,
    number,
    placedOn,
    notes,
    total: { amount: total, currency: customer.money },
    invoice: invoice === null ? null : Struct.pick(invoice, ["id", "number", "status"]),
    renewals: Array.filterMap(items, ({ domain, kind, periodEnd }) =>
      kind !== "domain_renew" || !isOwn(domain) || Predicate.isNull(periodEnd)
        ? Result.failVoid
        : Result.succeed(billed({ ...Struct.pick(domain, ["id", "name"]), until: periodEnd })),
    ),
    renewedServices: Array.filterMap(items, ({ kind, periodEnd: end, periodStart: start, service }) =>
      kind !== "service" ||
      !isOwn(service) ||
      service.orderId === id ||
      Predicate.isNull(start) ||
      Predicate.isNull(end)
        ? Result.failVoid
        : Result.succeed(billed({ ...serviceName(service), period: { start, end } })),
    ),
    services: Array.map(services, (service) =>
      billed({ ...serviceName(service), ...Struct.pick(service, ["parentId", "status", "quantity", "cycle"]) }),
    ),
    domains: Array.map(domains, (domain) => billed(Struct.omit(domain, ["registrar", "orderedFrom"]))),
    change:
      upgrade === null || !isOwn(upgrade.service)
        ? null
        : {
            service: serviceName(upgrade.service),
            ...changeFrom(upgrade),
            isMade: upgrade.appliedOn !== null,
            billed: billOf(upgrade.service.id),
          },
  };
};

/** An order of the account as its customer sees it. */
export const view = Effect.fn("Orders.view")(function* (id: OrderId) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const order = yield* details(id, customer.id);
  const { admin, createdAt, invoice, promotion, user } = order;
  const isCancellable = isUntouched(order);
  return {
    ...told(order),
    status: toldStatus(order),
    placedAt: createdAt,
    placedBy:
      admin === null && user === null ? null : { kind: user === null ? "admin" : "customer", name: user?.name ?? null },
    promotion: promotion?.code ?? null,
    isCancellable,
    givenUpOn: invoice !== null && isCancellable ? givenUpOn(invoice.dueOn, settings) : null,
  } satisfies OrderView;
});

/** Writes down what the customer has to say about an order, as long as nobody has dealt with it. */
export const note = Effect.fn("Orders.note")(function* (id: OrderId, { notes }: OrderNotes) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { orders } = tables;
  const order = yield* asked(writer.query.orders.findFirst({ where: { id, customerId: customer.id } }));
  if (order.status !== "pending") return yield* Ledger.refuse("order_not_pending");
  if (order.notes === notes) return undefined;
  yield* writer.update(orders).set({ notes }).where(eq(orders.id, id));
  return yield* auditAccount({ _tag: "OrderNoted", ...reference(order) });
});

/** An order as staff see it. */
export const staffView = Effect.fn("Orders.staffView")(function* (id: OrderId) {
  const order = yield* details(id);
  const { admin, customer, domains, invoice, ip, label, promotion, services, user } = order;
  return {
    ...told(order),
    status: order.status,
    promotion,
    label,
    customer: Struct.pick(customer, ["id", "name", "group"]),
    email: customer.email,
    gateway: invoice?.gateway ?? null,
    placedBy: placerOf(admin, user, customer.ownerId),
    ip,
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
