/** Turns what staff ask for into questions to the database. */
import { and, count, eq, exists, gte, inArray, isNotNull, lte, sql, type SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Array, DateTime, Effect } from "effect";

import type { Choices, CustomerConditions, DomainConditions, ServiceConditions } from "#domain/Conditions";
import { grants } from "#domain/Permission";
import type { CountryCode } from "#domain/Text";
import { LiveServiceStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Office } from "./Operation.ts";
import { self } from "./Staff.ts";

const { customers, domains, fields, fieldValues, productAddons, services, tlds } = tables;

/** The services that belong to another one. */
const addon = alias(services, "addon");

/** Nothing is asked for if nothing is named. */
const among = (column: SQLWrapper, named: ReadonlyArray<string>) =>
  Array.isReadonlyArrayNonEmpty(named) ? inArray(sql`${column}`, named) : undefined;

/** Those of the services in a query that are meant. */
export const ofServices = Effect.fnUntraced(function* (conditions: ServiceConditions) {
  const { read } = yield* Database;
  const { addons, cycles, products, servers, statuses } = conditions;
  return and(
    among(services.productId, products),
    among(services.serverId, servers),
    among(services.cycle, cycles),
    among(services.status, statuses),
    Array.isReadonlyArrayNonEmpty(addons)
      ? exists(
          read
            .select({ one: sql`1` })
            .from(addon)
            .where(
              and(
                eq(addon.parentId, services.id),
                inArray(addon.status, LiveServiceStatus.literals),
                inArray(addon.productId, addons),
              ),
            ),
        )
      : undefined,
  );
});

/** Those of the domains in a query that are meant. */
export const ofDomains = ({ extensions, statuses }: DomainConditions) =>
  and(among(domains.extension, extensions), among(domains.status, statuses));

/** Those of the customers in a query that are meant. */
export const ofCustomers = Effect.fnUntraced(function* (conditions: CustomerConditions) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const registeredOn = sql`(${customers.createdAt} at time zone ${DateTime.zoneToString(settings.timeZone)})::date`;
  const { countries, groups, languages, registeredFrom, registeredUntil, statuses } = conditions;
  const owned = yield* Effect.forEach(conditions.services, ({ atLeast, atMost, ...which }) =>
    Effect.map(ofServices(which), (isMeant) => ({
      atLeast,
      atMost,
      number: read
        .select({ number: count() })
        .from(services)
        .where(and(eq(services.customerId, customers.id), isMeant)),
    })),
  );
  const held = Array.map(conditions.domains, ({ atLeast, atMost, ...which }) => ({
    atLeast,
    atMost,
    number: read
      .select({ number: count() })
      .from(domains)
      .where(and(eq(domains.customerId, customers.id), ofDomains(which))),
  }));
  const filled = Array.map(conditions.fields, ({ field, is }) =>
    exists(
      read
        .select({ one: sql`1` })
        .from(fieldValues)
        .where(
          and(
            eq(fieldValues.customerId, customers.id),
            eq(fieldValues.fieldId, field),
            among(sql`${fieldValues.value} #>> '{}'`, is),
          ),
        ),
    ),
  );
  return and(
    among(customers.status, statuses),
    among(customers.groupId, groups),
    among(sql`${customers.address} ->> 'country'`, countries),
    among(customers.language, languages),
    registeredFrom === null ? undefined : gte(registeredOn, registeredFrom),
    registeredUntil === null ? undefined : lte(registeredOn, registeredUntil),
    ...Array.flatMap([...owned, ...held], ({ atLeast, atMost, number }) => [
      sql`(${number}) >= ${atLeast}`,
      atMost === null ? undefined : sql`(${number}) <= ${atMost}`,
    ]),
    ...filled,
  );
});

/** What staff can choose from. Servers are only for those who may see services. */
export const choices = Effect.gen(function* () {
  const { read } = yield* Database;
  const { permissions } = yield* self;
  const columns = { id: true, name: true } as const;
  const inOrder = { position: "asc", id: "asc" } as const;
  const country = sql<CountryCode>`${customers.address} ->> 'country'`;
  const found = yield* read.selectDistinct({ country }).from(customers).where(isNotNull(country)).orderBy(country);
  return {
    groups: yield* read.query.customerGroups.findMany({ columns, orderBy: { name: "asc" } }),
    products: yield* read.query.products.findMany({ columns, orderBy: inOrder }),
    addons: yield* read.query.products.findMany({
      columns,
      where: { RAW: (product) => inArray(product.id, read.select({ id: productAddons.addonId }).from(productAddons)) },
      orderBy: inOrder,
    }),
    servers: grants(permissions, "services")
      ? yield* read.query.servers.findMany({ columns, orderBy: { name: "asc" } })
      : [],
    countries: Array.map(found, (one) => one.country),
    extensions: Array.map(
      yield* read.select({ tld: tlds.tld }).from(tlds).orderBy(tlds.position, tlds.tld),
      ({ tld }) => tld,
    ),
    // What a password is cannot be asked, as it is sealed.
    fields: Array.filter(
      yield* read
        .select({ id: fields.id, name: fields.name, shape: fields.shape })
        .from(fields)
        .where(eq(fields.of, "customers"))
        .orderBy(fields.position, fields.key),
      ({ shape }) => shape._tag !== "Password",
    ),
  } satisfies Choices;
}).pipe(Effect.withSpan("Conditions.choices"));
