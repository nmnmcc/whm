/** From a cart to services, domains and the invoice that pays for them. */
import { and, eq, exists, inArray, sql } from "drizzle-orm";
import {
  Array,
  Effect,
  Equal,
  HashMap,
  Number,
  Option,
  Order,
  pipe,
  Predicate,
  Redacted,
  Result,
  String,
  Struct,
} from "effect";

import type { CustomerSession } from "#domain/Access";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { CartDomain, CartProduct } from "#domain/Cart";
import { type Cycle, after as daysAfter, isRecurring } from "#domain/Cycle";
import * as Discount from "#domain/Discount";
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
  type OrderSummary,
  type OrderView,
  type Placement,
  type Placer,
  type RenewalOrder,
  type StaffOrderView,
  statusesIn,
} from "#domain/Orders";
import type { PaidOrder } from "#domain/Others";
import { pageOf, size } from "#domain/Page";
import { givenUpOn } from "#domain/Pursuit";
import * as Rate from "#domain/Rate";
import { ownRegistrant } from "#domain/Registrant";
import type { Cell } from "#domain/Reports";
import * as Tax from "#domain/Tax";
import { needsName } from "#domain/TemporaryAddress";
import { resolve, type Translated } from "#domain/Translated";
import {
  type DomainStatus,
  type InvoiceStatus,
  isOpenDomain,
  type OrderStatus,
  type OwnOrderStatus,
  type ServiceStatus,
  type Setup,
} from "#domain/Vocabulary";
import { contentsName } from "#localization/Ordered";
import { placesName } from "#localization/Purchases";

import { Actor, asCustomer } from "./Actor.ts";
import * as Affiliates from "./Affiliates.ts";
import * as Blocks from "./Blocks.ts";
import * as Corrections from "./Corrections.ts";
import { isVerified } from "./Credentials.ts";
import * as CustomFields from "./CustomFields.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given, inAnyLanguage, matching, searchable } from "./database/Search.ts";
import * as Domains from "./Domains.ts";
import * as Failures from "./Failures.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer, mailStaff, provision } from "./Jobs.ts";
import * as Judging from "./Judging.ts";
import * as Ledger from "./Ledger.ts";
import * as Newcomers from "./Newcomers.ts";
import { Account, asked, auditAccount, first, known, Office, withAccount } from "./Operation.ts";
import * as Ordering from "./Ordering.ts";
import { stateOf } from "./OrderStates.ts";
import * as OwnFiles from "./OwnFiles.ts";
import * as PanelChoices from "./PanelChoices.ts";
import * as PaymentLinks from "./PaymentLinks.ts";
import * as Payments from "./Payments.ts";
import { type PlacedRegistrant, verifyRegistrant } from "./Places.ts";
import * as Pricing from "./Pricing.ts";
import * as Provisioning from "./Provisioning.ts";
import { aboutDomain, aboutService, ofOwnDomain, ofOwnService, ofPurchase, purchasesIn } from "./Purchases.ts";
import {
  itemName,
  itemTaxable,
  ofCustomer,
  ofInvoice,
  ofPayer,
  ofProduct,
  ofService,
  payerFrom,
  serviceName,
} from "./Reference.ts";
import * as RegistryFields from "./RegistryFields.ts";
import * as Renewals from "./Renewals.ts";
import { Vault } from "./security/Vault.ts";
import * as Services from "./Services.ts";
import * as SiteLeads from "./SiteLeads.ts";
import * as Stock from "./Stock.ts";
import * as Taxes from "./Taxes.ts";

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

/** What says when a service is set up: staff have, or else its product does. */
interface SetUpBy {
  readonly setup: Setup | null;
  readonly product: { readonly setup: Setup } | null;
}

/** What a service waits for that is not set up yet. What is not in the catalogue is left to staff. */
const awaitedBy = (order: Invoiced, { product, setup }: SetUpBy): Awaited => {
  const time = setup ?? product?.setup ?? "never";
  if (time === "never") return "staff";
  return time === "payment" && !isSettled(order) ? "payment" : "acceptance";
};

/** The same for a domain, which never waits for more than its payment. */
const domainAwaits = (order: Invoiced): Awaited => (isSettled(order) ? "acceptance" : "payment");

/** Whether a service is set up once its order is accepted, if nobody says otherwise. What waits for its payment goes on waiting. */
export const isDue = (order: Invoiced, { status, ...service }: SetUpBy & { readonly status: ServiceStatus }): boolean =>
  status === "pending" && awaitedBy(order, service) === "acceptance";

/** The same for a domain. */
export const isDomainDue = (order: Invoiced, { status }: { readonly status: DomainStatus }): boolean =>
  status === "pending" && domainAwaits(order) === "acceptance";

/** Records a service that was ordered, and gives the lines that bill it. */
const addService = Effect.fnUntraced(function* (
  { asking, isPaid, record }: Ordered,
  priced: Pricing.PricedService,
  parentId: ServiceId | null,
  { answers = {}, sshKey }: Pick<CartProduct, "answers" | "sshKey"> = {},
) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const { anchorDay, cycle, lines, period, product } = priced;
  if (sshKey !== undefined && !(yield* PanelChoices.takesKey(product))) {
    return yield* new Refused({ rule: "field_unknown", part: "sshKey" });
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
            "firstDiscount",
            "promotionId",
            "quantity",
            "recurringAmount",
          ]),
          customerId: customer.id,
          ...record,
          parentId,
          productId: product.id,
          sshKey,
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

/** Makes sure that what is set up under a name has one. No price depends on it, so a cart may lack it until now. */
const areNamed = (items: ReadonlyArray<Pricing.PricedItem>) =>
  Effect.forEach(
    items,
    ({ domain, parentId, product }, index) =>
      needsName(product) && Predicate.isNull(parentId) && Predicate.isNull(domain)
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
  { autoRenew = true, leadsTo }: Pick<Booking, "autoRenew" | "leadsTo">,
) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { item, tld, extras, firstAmount, firstDiscount, premium, recurringAmount, period, line } = priced;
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
          firstDiscount,
          recurringAmount,
          registeredOn: period.start,
          nextDue: isPaid ? period.end : period.start,
          nextInvoice: period.end,
          autoRenew,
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
  if (leadsTo !== undefined) {
    yield* SiteLeads.order({ id, name: item.name, registrar, extras: item.extras }, leadsTo);
  }
  return { id, lines: [{ ...line, domainId: id }, ...extraLines] satisfies ReadonlyArray<Invoices.Line> };
});

const addDomains = Effect.fnUntraced(function* (
  ordered: Ordered,
  domains: ReadonlyArray<Pricing.PricedDomain>,
  { registrant, ...wishes }: Pick<Booking, "autoRenew" | "leadsTo" | "registrant">,
) {
  if (domains.length === 0) return [];
  const { customer } = yield* Account;
  // Most domains are for whoever has the account, unless that does not say enough for a registry.
  const whom = Option.orElse(Option.fromNullOr(registrant), () => ownRegistrant(customer));
  if (Option.isNone(whom)) return yield* Ledger.refuse("registrant_required");
  const placed = yield* verifyRegistrant(whom.value);
  return yield* Effect.forEach(domains, (domain, index) =>
    addDomain(ordered, domain, placed, wishes).pipe(Pricing.about(`domains.${index}`)),
  );
});

/** How an order is recorded, whoever places it. */
interface Booking
  extends Pick<Placement, "autoRenew" | "gateway" | "leadsTo" | "notes" | "registrant">, Pick<Ordered, "asking"> {
  readonly isPaid: boolean;
}

/** Records what comes of a cart that is priced: services and domains that wait to be set up, and the lines for them. */
export const book = Effect.fn("Orders.book")(function* (
  { domains, products, promotion, renewals, renewedServices, totals }: Renewals.PricedCart,
  { asking, gateway, isPaid, notes, ...wishes }: Booking,
) {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  if (customer.status === "closed") return yield* Ledger.refuse("account_closed");
  yield* areNamed(products);
  const waits = Array.flatMap(products, ({ waitId }) => Array.fromNullishOr(waitId));
  yield* Stock.takeKept(countedIn(products), waits);
  const order = yield* Ordering.enter({
    total: totals.total,
    promotionId: promotion?.id ?? null,
    notes,
    toTell: settings.statistics !== null,
  });
  const ordered: Ordered = { record: { orderId: order.id, gateway }, isPaid, asking };
  const services = Array.flatten(yield* Effect.forEach(products, (item) => addItem(ordered, item)));
  const registered = yield* addDomains(ordered, domains, wishes);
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

/** Makes sure that whoever orders can do so now. */
export const admit = Effect.gen(function* () {
  const actor = yield* Actor;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  yield* Blocks.admitOrder(customer.id);
  if (actor._tag === "User" && settings.verifyEmail && !(yield* isVerified(actor.id))) {
    return yield* Ledger.refuse("email_not_verified");
  }
  return undefined;
});

/** What is said of an order that a customer pays for afterwards. */
interface Entering extends Pick<Placement, "autoRenew" | "gateway" | "leadsTo" | "notes" | "referrer" | "registrant"> {
  /** Whether the customer gets the mail that confirms the order. */
  readonly isConfirmed: boolean;
  readonly bill: Omit<Invoices.Bill, "gateway" | "lines" | "orderId">;
}

/** Records an order at the prices that were found for it, and raises its invoice. */
export const enter = Effect.fnUntraced(function* (
  priced: Renewals.PricedCart,
  { bill, isConfirmed, referrer, ...said }: Entering,
) {
  const { customer } = yield* Account;
  const { gateway } = said;
  const { lines, order, services } = yield* book(priced, { ...said, isPaid: false, asking: "first" });
  const affiliate = yield* Affiliates.referrerOf(referrer);
  if (affiliate !== undefined) {
    // An add-on earns nothing by itself.
    const referred = Array.filter(services, ({ parentId }) => parentId === null);
    yield* Affiliates.refer(affiliate.id, Array.map(referred, Struct.get("id")));
  }
  if (isConfirmed) yield* mailCustomer(customer.id, { _tag: "OrderConfirmation", orderId: order.id });
  yield* mailStaff({ _tag: "StaffNewOrder", orderId: order.id });
  const invoice = yield* Invoices.raise({ ...bill, lines, orderId: order.id, gateway: gateway ?? undefined });
  return { order, invoice };
});

/**
 * Turns a cart into services and domains that wait to be set up, and raises
 * the invoice for them.
 */
export const place = Effect.fn("Orders.place")(function* (placement: Placement) {
  const { cart, gateway, payer } = placement;
  const actor = yield* Actor;
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  yield* admit;
  if (Predicate.isNotNull(cart.promotion)) yield* Pricing.lockPromotion(cart.promotion);
  const priced = yield* Renewals.cart(cart, yield* Pricing.buyerOf(customer));
  const { total } = priced.totals;
  if (placement.total !== undefined && placement.total !== total) return yield* Ledger.refuse("price_changed");
  const isAgreed = actor._tag === "Admin" && !asCustomer(actor);
  const ways = yield* Payments.forOrder(customer, total, isAgreed);
  if (gateway !== null && !Array.contains(ways, gateway)) return yield* Ledger.refuse("way_not_offered");
  const { invoice, order } = yield* enter(priced, {
    ...placement,
    isConfirmed: true,
    bill: {
      // Whoever pays for them has as long as their link says.
      due: CalendarDate.addDays(today, Number.max(settings.firstInvoiceDays, payer?.days ?? 0)),
      // It takes the place of a bill that would have been charged.
      owed:
        payer === undefined &&
        priced.products.length + priced.domains.length + priced.renewedServices.length === 0 &&
        Array.every(priced.renewals, ({ domain }) => domain.autoRenew),
      purchaseOrder: placement.purchaseOrder,
      announce: settings.mailFirstInvoice,
    },
  });
  if (payer !== undefined && invoice.status === "unpaid") {
    yield* PaymentLinks.share({ ...payer, invoices: [invoice.id] });
  }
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
          columns: { id: true, parentId: true, status: true, terminatedOn: true, setup: true, isWelcomed: true },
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
export const toldStatus = ({ status }: { readonly status: OrderStatus }): OwnOrderStatus =>
  status === "fraud" ? "cancelled" : status;

/** Whether a service or a domain still belongs to a customer, as it can have been given to somebody else since. */
const isOf =
  (customerId: CustomerId) =>
  <A extends { readonly customerId: CustomerId }>(one: A | null): one is A =>
    one?.customerId === customerId;

/** How many of the different things in an order a list names. */
const mentioned = 3;

/** What a list reads of an order to name what is in it. */
const ofContents = {
  invoice: {
    ...ofInvoice,
    with: { items: { ...ofPurchase, columns: { ...ofPurchase.columns, kind: true } } },
  },
  services: { ...ofService, columns: { ...ofService.columns, quantity: true }, orderBy: { id: "asc" } },
  domains: { columns: { id: true, name: true, kind: true, years: true }, orderBy: { id: "asc" } },
  upgrade: ofChange,
} as const;

const withContents = Effect.fnUntraced(function* (ids: ReadonlyArray<OrderId>) {
  const { read } = yield* Database;
  return yield* read.query.orders.findMany({
    where: { id: { in: [...ids] } },
    columns: { id: true, customerId: true },
    with: ofContents,
  });
});
type WithContents = Effect.Success<ReturnType<typeof withContents>>[number];

/** What is in an order, and what it is for. */
const contentsOf = (
  customerId: CustomerId,
  { domains, invoice, services, upgrade: change }: Pick<WithContents, keyof typeof ofContents>,
): Pick<OrderEntry, "about" | "contents"> => {
  const isOwn = isOf(customerId);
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
    contents: { first: Array.take(contents, mentioned), count: contents.length },
    about: purchasesIn(customerId, lines, [
      ...Array.map(services, aboutService),
      ...Array.map(domains, aboutDomain),
      ...(upgrade === null ? [] : [aboutService(upgrade.service)]),
    ]),
  };
};

/** The same of some orders of any customers, by the order. */
export const contentsIn = (ids: ReadonlyArray<OrderId>) =>
  Effect.map(withContents(ids), (found) =>
    HashMap.fromIterable(Array.map(found, (order) => [order.id, contentsOf(order.customerId, order)] as const)),
  );

/** The orders of the account that are asked for, the newest first: so many of them at most, or all. */
const select = Effect.fnUntraced(function* (
  { about, from, part, search = "", until }: OrderSelection,
  before?: OrderId,
  limit?: number,
) {
  const { read } = yield* Database;
  const { currency, customer } = yield* Account;
  const isNamed = { RAW: ({ name }: typeof tables.products) => given(matching(search, inAnyLanguage(name))) };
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
                        given(matching(search, inAnyLanguage(sql`${custom} -> 'name'`))),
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
    with: ofContents,
    orderBy: { id: "desc" },
    ...(limit === undefined ? {} : { limit }),
  });
  const money = Struct.pick(currency, ["code", "decimals"]);
  return Array.map(found, ({ domains, invoice, services, total: amount, upgrade, ...order }): OrderEntry => ({
    ...order,
    status: toldStatus(order),
    invoice: invoice === null ? null : Struct.omit(invoice, ["items"]),
    total: { amount, currency: money },
    ...contentsOf(customer.id, { domains, invoice, services, upgrade }),
  }));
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
export const placerOf = (
  admin: { readonly name: string } | null,
  user: { readonly id: UserId; readonly name: string } | null,
  ownerId: UserId | null,
): Placer | null => {
  if (admin !== null) return { as: "staff", name: admin.name };
  return user === null ? null : { as: user.id === ownerId ? "owner" : "contact", name: user.name };
};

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

const ofServer = { columns: { id: true, name: true } } as const;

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
        acceptedAt: true,
        createdAt: true,
      },
      with: {
        customer: {
          ...ofPayer,
          columns: { ...ofPayer.columns, createdAt: true, email: true, language: true, ownerId: true },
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
            choices: true,
            setup: true,
            isWelcomed: true,
            packageName: true,
            language: true,
            recurringAmount: true,
            nextDue: true,
            completesOn: true,
            endsOn: true,
          },
          with: {
            product: {
              columns: {
                name: true,
                module: true,
                moduleSettings: true,
                serverGroup: true,
                setup: true,
                taxable: true,
              },
            },
            server: ofServer,
            parent: { columns: { serverId: true }, with: { server: ofServer } },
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
            recurringAmount: true,
            nextDue: true,
            autoRenew: true,
            authCode: true,
          },
          with: {
            extras: { where: { endsOn: { isNull: true } }, columns: { recurringAmount: true } },
            tld: { columns: { authCodeRequired: true } },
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
 * Whether nothing of an order is paid, runs or is on its way. Only then can its customer cancel it. Nobody has seen the
 * money yet that they have only said to send themselves.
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
  (invoice.hold === null || invoice.hold._tag === "Transfer") &&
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
    domains: Array.map(domains, (domain) =>
      billed({
        ...Struct.pick(domain, ["id", "name", "kind", "years", "status"]),
        lacksCode: Domains.lacksCode(domain),
      }),
    ),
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

/** The day from which more is due for a service. That of one that is not set up yet begins with its order. */
const renewalOf = (service: Details["services"][number]) =>
  isPending(service) ? service.nextDue : Services.nextPayment(service);

/** The same for a domain, unless it ends then. */
const renewalOfDomain = ({ autoRenew, nextDue, status }: Details["domains"][number]) =>
  isOpenDomain(status) && autoRenew ? nextDue : null;

/** The first day on which something in an order is paid again. Before it is accepted, nobody knows from when it runs. */
const renewsOn = ({ domains, services, status }: Details, today: CalendarDate.CalendarDate) =>
  status === "active"
    ? pipe(
        Array.filter([...Array.map(services, renewalOf), ...Array.map(domains, renewalOfDomain)], Predicate.isNotNull),
        Array.filter((day) => CalendarDate.isAfter(day, today)),
        Array.sortWith((day) => day, Order.String),
        Array.head,
        Option.getOrNull,
      )
    : null;

/** What the customer pays then, with the taxes of today. */
const nextOf = Effect.fnUntraced(function* (order: Details) {
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  const on = renewsOn(order, today);
  if (on === null) return null;
  const { relief, taxes } = yield* Taxes.ofAccount(customer);
  const terms = { discount: order.customer.group?.discount ?? Rate.zero, relief };
  const line = (agreed: Discount.Agreed, times: number, what: Discount.Taxable) => ({
    ...what,
    amount: Amount.times(Discount.due(agreed, terms, what), times),
  });
  const ofDomains = { taxable: settings.taxDomains };
  const lines = [
    ...Array.flatMap(order.services, (service) =>
      renewalOf(service) === on ? [line(service.recurringAmount, 1, itemTaxable(service))] : [],
    ),
    ...Array.flatMap(order.domains, (domain) =>
      renewalOfDomain(domain) === on
        ? [
            line(domain.recurringAmount, 1, ofDomains),
            ...Array.map(domain.extras, ({ recurringAmount: yearly }) => line(yearly, domain.years, ofDomains)),
          ]
        : [],
    ),
  ];
  return { on, total: { amount: Tax.compute(taxes, lines).total, currency: order.customer.money } };
});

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
    givenUpOn: isCancellable && invoice !== null && invoice.hold === null ? givenUpOn(invoice.dueOn, settings) : null,
    next: yield* nextOf(order),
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

/** What the things in an order cost from now on, and where they are. */
const goingOn = Effect.fnUntraced(function* ({ customer }: Details) {
  const { settings } = yield* Office;
  const { due } = payerFrom(customer, yield* Taxes.now);
  return {
    keptFor: (service: Details["services"][number]) => ({
      server: service.server ?? service.parent?.server ?? null,
      recurring: renewalOf(service) === null ? null : due(service.recurringAmount, itemTaxable(service)),
    }),
    heldFor: ({ recurringAmount, registrar, status: now }: Details["domains"][number]) => ({
      registrar,
      recurring: isOpenDomain(now) ? due(recurringAmount, { taxable: settings.taxDomains }) : null,
    }),
  };
});

/** An order as staff see it. */
export const staffView = Effect.fn("Orders.staffView")(function* (id: OrderId) {
  const order = yield* details(id);
  const { admin, customer, domains, invoice, ip, label, promotion, services, user } = order;
  const seen = told(order);
  const { today } = yield* Office;
  const { heldFor, keptFor } = yield* goingOn(order);
  return {
    ...seen,
    services: Array.zipWith(seen.services, services, (service, kept) => ({ ...service, ...keptFor(kept) })),
    domains: Array.zipWith(seen.domains, domains, (domain, held) => ({ ...domain, ...heldFor(held) })),
    status: order.status,
    state: yield* stateOf(id),
    acceptedAt: order.acceptedAt,
    dueOn: invoice?.status === "unpaid" ? invoice.dueOn : null,
    renewsOn: renewsOn(order, today),
    placedAt: order.createdAt,
    promotion,
    label,
    customer: Struct.pick(customer, ["id", "name", "group"]),
    email: customer.email,
    language: customer.language,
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
    checks: yield* Judging.checksOf(order),
    payment: yield* Judging.paymentOf(order),
    failures: yield* Failures.about([
      ...Array.map(services, Struct.get("id")),
      ...Array.map(domains, Struct.get("id")),
    ]),
    waiting: {
      services: yield* Effect.forEach(Array.filter(services, isPending), (service) => {
        const { parent, product, server } = service;
        const panel = product?.module ?? null;
        return Effect.all([
          Predicate.isNull(product) || Predicate.isNull(panel)
            ? Effect.succeedNone
            : Provisioning.nextServer(panel, product.serverGroup, parent?.serverId ?? null),
          PanelChoices.view(service, product),
        ]).pipe(
          Effect.map(([next, account]) => ({
            ...serviceName(service),
            ...Struct.pick(service, ["isWelcomed", "username"]),
            server,
            waitsFor: awaitedBy({ invoice }, service),
            panel,
            next: Option.getOrNull(Option.map(next, Struct.pick(["id", "name"]))),
            account,
          })),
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
