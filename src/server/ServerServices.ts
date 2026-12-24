/** The services on a server: what they are of, what they bring in, and which of them take the most of its storage. */
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Array, Effect, HashMap, Number, Struct } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { ServerId, ServiceId } from "#domain/Ids";
import type { ServerServices, StorageUse } from "#domain/Servers";
import type { Translated } from "#domain/Translated";
import { LiveServiceStatus, OpenServiceStatus, RunningServiceStatus } from "#domain/Vocabulary";

import { often } from "./Connections.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { asked, Office } from "./Operation.ts";
import { inOwn } from "./ProductSales.ts";
import { isRecurring, itemName, itemTaxable, monthly, worth } from "./ReportQueries.ts";
import * as Taxes from "./Taxes.ts";

const { currencies, customerGroups, customers, products, services, usageDays } = tables;

const named = sql<Translated>`${itemName}`;

const there = (id: ServerId) =>
  Effect.flatMap(Database, ({ read }) => asked(read.query.servers.findFirst({ where: { id }, columns: { id: true } })));

/** By what they are of. An add-on in the account of its service has no server itself. */
export const byProduct = Effect.fn("ServerServices.byProduct")(function* (id: ServerId) {
  yield* there(id);
  const { read } = yield* Database;
  const money = yield* inOwn;
  const parent = alias(services, "parent");
  const earned = sql`sum(${worth(monthly(services, itemTaxable, { relieved: yield* Taxes.relieved }))})
    filter (where ${isRecurring(services)})`;
  const found = yield* read
    .select({
      id: products.id,
      name: named,
      running: often(sql`${inArray(services.status, [...RunningServiceStatus.literals])}`),
      suspended: often(sql`${services.status} = 'suspended'`),
      pending: often(sql`${services.status} = 'pending'`),
      worth: sql`coalesce(${earned}, 0)`.mapWith(globalThis.Number),
    })
    .from(services)
    .innerJoin(customers, eq(customers.id, services.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .leftJoin(products, eq(products.id, services.productId))
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .leftJoin(parent, eq(parent.id, services.parentId))
    .where(
      and(
        eq(sql`coalesce(${services.serverId}, ${parent.serverId})`, id),
        inArray(services.status, [...OpenServiceStatus.literals]),
      ),
    )
    .groupBy(products.id, named)
    .orderBy(desc(sql`count(*)`), products.id);
  return {
    products: Array.map(found, ({ worth: own, ...line }) => ({ ...line, income: money(own) })),
    income: money(Number.sumAll(Array.map(found, Struct.get("worth")))),
  } satisfies ServerServices;
});

/** What each of some services brings in a month. Those that are not paid for again and again are left out. */
export const incomesOf = Effect.fn("ServerServices.incomesOf")(function* (ids: ReadonlyArray<ServiceId>) {
  const { read } = yield* Database;
  const money = yield* inOwn;
  const found = yield* read
    .select({
      id: services.id,
      worth: sql`${worth(monthly(services, itemTaxable, { relieved: yield* Taxes.relieved }))}`.mapWith(
        globalThis.Number,
      ),
    })
    .from(services)
    .innerJoin(customers, eq(customers.id, services.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .leftJoin(products, eq(products.id, services.productId))
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .where(and(inArray(services.id, [...ids]), isRecurring(services)));
  return HashMap.fromIterable(Array.map(found, ({ id, worth: own }) => [id, money(own)] as const));
});

/** So many are told of. The report has all. */
const shown = 5;

/** The services that come nearest to the limit of their storage, by what their panel told in the last week. */
export const fullest = Effect.fn("ServerServices.fullest")(function* (id: ServerId) {
  yield* there(id);
  const { read } = yield* Database;
  const { today } = yield* Office;
  const latest = read
    .selectDistinctOn([usageDays.serviceId], {
      serviceId: usageDays.serviceId,
      used: usageDays.amount,
      limit: usageDays.quota,
    })
    .from(usageDays)
    .where(and(eq(usageDays.metric, "disk"), gte(usageDays.day, CalendarDate.addDays(today, -7))))
    .orderBy(usageDays.serviceId, desc(usageDays.day))
    .as("latest");
  const found = yield* read
    .select({
      id: services.id,
      domain: services.domain,
      product: named,
      customer: { id: customers.id, name: customers.name },
      used: latest.used,
      limit: latest.limit,
    })
    .from(latest)
    .innerJoin(services, eq(services.id, latest.serviceId))
    .innerJoin(customers, eq(customers.id, services.customerId))
    .leftJoin(products, eq(products.id, services.productId))
    .where(and(eq(services.serverId, id), inArray(services.status, [...LiveServiceStatus.literals])))
    .orderBy(sql`${latest.used}::float8 / nullif(${latest.limit}, 0) desc nulls last`, desc(latest.used), services.id)
    .limit(shown);
  return found satisfies ReadonlyArray<StorageUse>;
});
