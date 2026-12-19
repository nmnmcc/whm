/** From a cart to services, domains and the invoice that pays for them. */
import { and, eq, inArray, sql } from "drizzle-orm";
import { Array, Effect, Order, Predicate, Record, Redacted, Schema, Struct } from "effect";

import { Cart, type CartDomain } from "#domain/Cart";
import { isRecurring } from "#domain/Cycle";
import type { OrderId, ProductId } from "#domain/Ids";
import { Registrant } from "#domain/Registrant";
import { Line, Notes } from "#domain/Text";

import { Actor, columns } from "./Actor.ts";
import * as Affiliates from "./Affiliates.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer, mailStaff, provision } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import { Account, accountWording, asked, auditAccount, first, known, Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";

export const Placement = Schema.Struct({
  cart: Cart,
  /** For whom the domains are registered. */
  registrant: Schema.NullOr(Registrant),
  /** How the customer wants to pay. */
  gateway: Schema.NullOr(Schema.NonEmptyString),
  notes: Notes,
  /** The code of the affiliate who brought the customer. */
  referrer: Schema.NullOr(Line),
});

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
const addService = Effect.fnUntraced(function* (orderId: OrderId, priced: Pricing.PricedProduct) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const wording = yield* accountWording;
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
          ...days(cycle, period),
        })
        .returning({ id: tables.services.id }),
    ),
  );
  const addons = yield* Effect.forEach(priced.addons, ({ addon, ...billed }) =>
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
      const name = Pricing.named(wording, wording.translate(addon.name), domain);
      return {
        kind: "addon",
        serviceAddonId,
        description: Pricing.during(wording, name, billed.period),
        amount: billed.firstAmount,
        taxable: addon.taxable,
        period: billed.period,
      } satisfies Invoices.Line;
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
  const { item, tld, firstAmount, recurringAmount, period, line } = priced;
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
  orderId: OrderId,
  domains: ReadonlyArray<Pricing.PricedDomain>,
  registrant: Registrant | null,
) {
  if (domains.length === 0) return [];
  if (Predicate.isNull(registrant)) return yield* Ledger.refuse("registrant_required");
  return yield* Effect.forEach(domains, (domain) => addDomain(orderId, domain, registrant));
});

/**
 * Turns a cart into services and domains that wait to be set up, and raises
 * the invoice for them.
 */
export const place = Effect.fn("Orders.place")(function* ({
  cart,
  registrant,
  gateway,
  notes,
  referrer,
}: typeof Placement.Type) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  const { customer } = yield* Account;
  const { settings, today } = yield* Office;
  if (customer.status === "closed") return yield* Ledger.refuse("account_closed");
  if (actor._tag === "Customer" && settings.verifyEmail && Predicate.isNull(customer.verifiedAt)) {
    return yield* Ledger.refuse("email_not_verified");
  }
  if (Predicate.isNotNull(cart.promotion)) yield* Pricing.lockPromotion(cart.promotion);
  const priced = yield* Pricing.cart(cart, yield* Pricing.buyerOf(customer));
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
          total: priced.totals.total,
          placedOn: today,
          ip: columns(actor).ip,
          notes,
        })
        .returning(),
    ),
  );
  const services = yield* Effect.forEach(priced.products, (product) => addService(order.id, product));
  const domains = yield* addDomains(order.id, priced.domains, registrant);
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
    lines: [...Array.flatMap(services, Struct.get("lines")), ...domains],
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
      },
    });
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
  yield* auditAccount({ _tag: "OrderAccepted", ...reference(order) });
});

export const accept = Effect.fn("Orders.accept")(function* (id: OrderId) {
  const order = yield* asked(find(id));
  return order.status === "pending" ? yield* activate(order) : yield* Ledger.refuse("order_not_pending");
});

/** Accepts an order because it is paid, if the operator wants that. */
export const paid = Effect.fn("Orders.paid")(function* (id: OrderId) {
  const { settings } = yield* Office;
  const order = yield* known(find(id));
  if (settings.acceptPaidOrders && order.status === "pending") yield* activate(order);
});

/** Withdraws an order with its unpaid invoice, and whatever was not set up yet. */
export const withdraw = Effect.fn("Orders.withdraw")(function* (id: OrderId, status: "cancelled" | "fraud") {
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
  yield* writer
    .update(domains)
    .set({ status })
    .where(and(eq(domains.orderId, id), inArray(domains.status, ["pending", "pending_transfer"])));
  yield* takeStock(Array.map(ended, Struct.get("productId")), -1);
  if (Predicate.isNotNullish(order.invoice) && order.invoice.status === "unpaid") {
    yield* Invoices.cancel(yield* Ledger.invoiceOf(order.invoice.id));
  }
  return yield* auditAccount({ _tag: status === "fraud" ? "OrderMarkedFraud" : "OrderCancelled", ...reference(order) });
});
