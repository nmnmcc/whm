/**
 * How far somebody gets in an account. An owner lets some in to one website only. That is what the account has under a
 * domain: the domain, the services that are known by it with their add-ons, and the tickets and projects about those.
 */
import { and, eq, isNull, or, type SQL, sql, type SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Array, Context, Effect, Option, Predicate, Schema } from "effect";

import type { Rights } from "#domain/ContactRights";
import type { ContactId, CustomerId } from "#domain/Ids";
import { HostName } from "#domain/Text";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";

const { domains, projects, services, ticketAliases, tickets } = tables;

interface Limit {
  readonly website: HostName;
  /** Whose limit it is. */
  readonly contactId: ContactId;
}

/** The only website that whoever acts gets to. Without one they get to all, as staff do, and what wsctl does by itself. */
export const OnlyWebsite = Context.Reference<Limit | null>("wsctl/server/Reach/OnlyWebsite", {
  defaultValue: () => null,
});

/** The limit of a contact, if they have one. */
export const limitOf = (id: ContactId, rights: Rights | null): Limit | null => {
  const website = rights?.website ?? null;
  return website === null ? null : { website, contactId: id };
};

type Columns<Name extends string, Table> = Pick<Table, Name & keyof Table>;

const main = alias(services, "main");

const isServiceOf = (website: HostName, { domain, parentId }: Columns<"domain" | "parentId", typeof services>) =>
  or(
    eq(domain, website),
    sql`exists (select from ${services} ${main} where ${and(eq(main.id, parentId), eq(main.domain, website))})`,
  );

const isAbout = (website: HostName, serviceId: SQLWrapper) =>
  sql`exists (select from ${services} where ${and(eq(services.id, serviceId), isServiceOf(website, services))})`;

/** A condition for those who get to one website, and none for the others. */
const within = <Table>(condition: (limit: Limit, table: Table) => SQL | undefined) =>
  Effect.map(
    OnlyWebsite,
    (limit) =>
      (table: Table): SQL | undefined =>
        Predicate.isNull(limit) ? undefined : condition(limit, table),
  );

export const ofServices = within(({ website }, service: Columns<"domain" | "parentId", typeof services>) =>
  isServiceOf(website, service),
);

export const ofDomains = within(({ website }, { name }: Columns<"name", typeof domains>) => eq(name, website));

export const ofProjects = within(({ website }, { serviceId }: Columns<"serviceId", typeof projects>) =>
  isAbout(website, serviceId),
);

/** Whoever has opened a ticket sees it as well if it is about nothing in particular. */
export const ofTickets = within(({ contactId, website }, ticket: Columns<"contactId" | "serviceId", typeof tickets>) =>
  or(isAbout(website, ticket.serviceId), and(isNull(ticket.serviceId), eq(ticket.contactId, contactId))),
);

/** A ticket keeps the number of each that has become a part of it. */
const isNumbered = (number: string) =>
  or(
    sql`${tickets.number} = ${number}`,
    sql`exists (select from ${ticketAliases} where ${and(eq(ticketAliases.ticketId, tickets.id), sql`${ticketAliases.number} = ${number}`)})`,
  );

/** By which part of the address of a call each kind of record is found. */
type Named = Readonly<Record<string, string | undefined>>;

const isWebsite = (name: string | undefined, limit: Limit | null): boolean =>
  Option.exists(Schema.decodeUnknownOption(HostName)(name), (one) => one === limit?.website);

/** Whether what an address names belongs to the website that whoever acts gets to. */
export const holds = Effect.fnUntraced(function* (
  customerId: CustomerId,
  kind: "domain" | "project" | "service" | "ticket" | "website",
  { domain, id = "", name = domain, number = "" }: Named,
) {
  if (kind === "website") return isWebsite(name, yield* OnlyWebsite);
  const { read } = yield* Database;
  const one = { found: sql`true` };
  const found = {
    domain: read
      .select(one)
      .from(domains)
      .where(and(eq(domains.customerId, customerId), sql`${domains.id}::text = ${id}`, (yield* ofDomains)(domains))),
    project: read
      .select(one)
      .from(projects)
      .where(
        and(eq(projects.customerId, customerId), sql`${projects.id}::text = ${id}`, (yield* ofProjects)(projects)),
      ),
    service: read
      .select(one)
      .from(services)
      .where(
        and(eq(services.customerId, customerId), sql`${services.id}::text = ${id}`, (yield* ofServices)(services)),
      ),
    ticket: read
      .select(one)
      .from(tickets)
      .where(and(eq(tickets.customerId, customerId), isNumbered(number), (yield* ofTickets)(tickets))),
  };
  return Array.isReadonlyArrayNonEmpty(yield* found[kind].pipe(Effect.orDie));
});

/** Whether a service or a domain with this ID belongs to it, or whoever acts gets to all of the account. */
export const holdsEither = Effect.fnUntraced(function* (customerId: CustomerId, id: string) {
  return (
    Predicate.isNull(yield* OnlyWebsite) ||
    (yield* holds(customerId, "service", { id })) ||
    (yield* holds(customerId, "domain", { id }))
  );
});
