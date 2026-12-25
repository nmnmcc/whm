/** The orders of all customers, as staff look for them: where each of them is, and what is in it. */
import { and, count, desc, eq, gte, inArray, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import { Array, Effect, HashMap, Number, Option, Schema, Struct } from "effect";

import { Network } from "#domain/Network";
import {
  type OrderCounts,
  type OrderCountsFilter,
  OrderSequence,
  type OrderState,
  type PaymentState,
  paymentIn,
  type StaffOrderEntry,
  type StaffOrderFilter,
} from "#domain/Orders";
import { size } from "#domain/Page";
import { InvoiceStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import { ordered } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { isFrom, matching, searchable } from "./database/Search.ts";
import { isRegistration, isSetup } from "./Failures.ts";
import { contentsIn, placerOf } from "./Orders.ts";

const {
  admins,
  currencies,
  customerGroups,
  customers,
  domains,
  failures,
  invoices,
  orderLabels,
  orders,
  services,
  users,
} = tables;

/** Whether something in an order was to be set up, and could not be. Nobody has tried it again or done without it since. */
const unmade = sql`(exists (
  select from ${services} join ${failures} on ${isSetup(failures, services.id)}
  where ${services.orderId} = ${orders.id} and ${services.status} = 'pending'
) or exists (
  select from ${domains} join ${failures} on ${isRegistration(failures, domains.id)}
  where ${domains.orderId} = ${orders.id} and ${domains.status} in ('pending', 'pending_registration', 'pending_transfer')
))`;

/** What the status of an invoice has to be, for each answer to whether its order is paid. */
const paidAs = (payment: PaymentState) =>
  inArray(
    invoices.status,
    Array.filter(InvoiceStatus.literals, (status) => paymentIn[status] === payment),
  );

/** Where an order is. What a filter finds is what the list says. */
const stateNow = sql<OrderState>`case
  when ${orders.status} <> 'active' then ${orders.status}::text
  when ${unmade} then 'failed'
  when ${paidAs("unpaid")} then 'unpaid'
  else 'active'
end`;

/** Finds orders by their number, their customer, a domain in them, or the address that they came from. */
const mentioning = Effect.fnUntraced(function* (search: string) {
  const { read } = yield* Database;
  const network = Schema.decodeOption(Network)(search);
  return or(
    matching(search, searchable.order(orders)),
    Option.isNone(network) ? undefined : isFrom(orders.ip, network.value),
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

type OrderSelection = Omit<StaffOrderFilter, "before" | "order">;

/** What a filter asks of orders and their invoices. */
const meant = Effect.fnUntraced(function* (filter: OrderSelection) {
  const { customerId, labelId, network, payment, placedFrom, placedUntil, promotionId, search, status } = filter;
  const conditions: ReadonlyArray<SQL | undefined> = [
    status === undefined ? undefined : eq(stateNow, status),
    customerId === undefined ? undefined : eq(orders.customerId, customerId),
    labelId === undefined ? undefined : eq(orders.labelId, labelId),
    promotionId === undefined ? undefined : eq(orders.promotionId, promotionId),
    payment === undefined ? undefined : payment === "none" ? or(isNull(invoices.id), paidAs(payment)) : paidAs(payment),
    network === undefined ? undefined : isFrom(orders.ip, network),
    placedFrom === undefined ? undefined : gte(orders.placedOn, placedFrom),
    placedUntil === undefined ? undefined : lte(orders.placedOn, placedUntil),
    search === undefined ? undefined : yield* mentioning(search),
  ];
  return and(...conditions);
});

/** The IDs of the orders that match, for a query about something else of them. */
export const thoseThatMatch = Effect.fn("OrderList.thoseThatMatch")(function* (filter: OrderSelection) {
  const { read } = yield* Database;
  return read
    .select({ id: orders.id })
    .from(orders)
    .leftJoin(invoices, eq(invoices.id, orders.invoiceId))
    .where(yield* meant(filter));
});

/** The same as they are, those of the latest first. */
export const idsOf = Effect.fn("OrderList.idsOf")(function* (filter: OrderSelection, most: number) {
  const found = yield* thoseThatMatch(filter);
  return yield* found.orderBy(desc(orders.id)).limit(most);
});

/** How many orders match in each part of the list. */
export const counts = Effect.fn("OrderList.counts")(function* (filter: OrderCountsFilter) {
  const { read } = yield* Database;
  const found = yield* (
    read
      .select({ state: stateNow, count: count() })
      .from(orders)
      .leftJoin(invoices, eq(invoices.id, orders.invoiceId))
      .where(yield* meant(filter))
      // The first of what is selected, as the database takes the same expression with other parameters for another one.
      .groupBy(sql`1`)
  );
  const inState = (state: OrderState) =>
    Number.sumAll(
      Array.map(
        Array.filter(found, (each) => each.state === state),
        Struct.get("count"),
      ),
    );
  return {
    all: Number.sumAll(Array.map(found, Struct.get("count"))),
    pending: inState("pending"),
    failed: inState("failed"),
    unpaid: inState("unpaid"),
    active: inState("active"),
    cancelled: inState("cancelled"),
    fraud: inState("fraud"),
  } satisfies OrderCounts;
});

/** The orders that match, in the order that staff ask for. */
export const list = Effect.fn("OrderList.list")(function* (filter: StaffOrderFilter) {
  const { read } = yield* Database;
  const sequence = ordered(OrderSequence, filter, orders.id, {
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
      state: stateNow,
      placedOn: orders.placedOn,
      placedAt: orders.createdAt,
      total: orders.total,
      currency: { code: currencies.code, decimals: currencies.decimals },
      customer: { id: customers.id, name: customers.name },
      ownerId: customers.ownerId,
      group: { name: customerGroups.name, hue: customerGroups.hue },
      invoice: { id: invoices.id, number: invoices.number, status: invoices.status },
      gateway: invoices.gateway,
      label: { id: orderLabels.id, name: orderLabels.name, status: orderLabels.status },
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
  const { entries, next } = sequence.partOf(found);
  const inside = yield* contentsIn(Array.map(entries, Struct.get("id")));
  return {
    entries: Array.map(
      entries,
      ({ admin, currency, customer, group, ownerId, total, user, ...order }): StaffOrderEntry => {
        const { about, contents } = HashMap.getUnsafe(inside, order.id);
        return {
          ...order,
          customer: { ...customer, group },
          total: { amount: total, currency },
          placedBy: placerOf(admin, user, ownerId),
          about,
          contents,
        };
      },
    ),
    next,
  };
});
