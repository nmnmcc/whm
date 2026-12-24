/**
 * What is here already, as far as an import comes across it: what the records there may name, what came before, and
 * what may be there only once.
 */
import { and, eq, inArray, isNotNull, type SQL, type SQLWrapper, sql } from "drizzle-orm";
import { Array, Effect, Function, Option, Record, Result, String, Struct } from "effect";

import type { CustomerId } from "#domain/Ids";
import { type ImportFault, type ImportFile, ImportKind, type ImportNames } from "#domain/Imports";
import { Language } from "#domain/Language";
import type { Translated } from "#domain/Translated";
import { OpenDomainStatus, OpenServiceStatus } from "#domain/Vocabulary";

import { Database } from "../database/Database.ts";
import * as tables from "../database/schema/index.ts";
import * as Logins from "../Logins.ts";
import { officeWording } from "../Operation.ts";
import { readIn, type Row, type Tables } from "./Reading.ts";

/** Whether a column has one of some values, of which there can be more than a query may have parameters. */
export const oneOf = (column: SQLWrapper, values: Iterable<string>, type: "text" | "uuid" = "text"): SQL =>
  sql`${column} = any(${sql.param([...values])}::${sql.raw(type)}[])`;

const folded = (name: string): string => String.toLowerCase(String.trim(name));

/** Something with the names that it goes by. People know it by the first. */
interface Named<A> {
  readonly one: A;
  readonly names: ReadonlyArray<string>;
}

const withNames = <A>(all: ReadonlyArray<A>, namesOf: (one: A) => ReadonlyArray<string>): ReadonlyArray<Named<A>> =>
  Array.map(all, (one) => ({ one, names: namesOf(one) }));

/** What each name means. What two are called names neither of them. */
const meanings = <A>(all: ReadonlyArray<Named<A>>): Readonly<Record<string, Option.Option<A>>> =>
  Record.map(
    Array.groupBy(
      Array.flatMap(all, ({ names, one }) =>
        Array.map(Array.dedupe(Array.map(names, folded)), (name) => [name, one] as const),
      ),
      ([name]) => name,
    ),
    ([[, first], ...others]) => (Array.isReadonlyArrayEmpty(others) ? Option.some(first) : Option.none<A>()),
  );

/** Finds what somebody names. */
const byName = <A>(all: ReadonlyArray<Named<A>>) => {
  const found = meanings(all);
  return (name: string): Result.Result<A, ImportFault> =>
    Record.get(found, folded(name)).pipe(
      Option.flatten,
      Result.fromOption((): ImportFault => ({ _tag: "Unassigned", value: name })),
    );
};

/** What an origin is called among all of a source. */
export const originName = (kind: ImportKind, id: string): string => `${kind}:${id}`;

/** What stands in a column of a file, each once. */
const cellsOf = (rows: ReadonlyArray<Pick<Row<ImportFile>, "cells">>, column: string): ReadonlyArray<string> =>
  Array.dedupe(
    Array.filterMap(rows, ({ cells }) =>
      Result.map(Result.fromNullishOr(cells[column], Function.constVoid), String.trim),
    ),
  );

/** The IDs that the files name, by what they are IDs of: the records themselves, and others that these belong to. */
const namedIn = (files: Tables): Readonly<Record<ImportKind, ReadonlyArray<string>>> => ({
  customers: [
    ...cellsOf(files.customers, "id"),
    ...Array.flatMap(["contacts", "services", "domains", "invoices", "payments", "tickets"] as const, (file) =>
      cellsOf(files[file], "customer"),
    ),
  ],
  contacts: cellsOf(files.contacts, "id"),
  services: [
    ...cellsOf(files.services, "id"),
    ...cellsOf(files.services, "parent"),
    ...cellsOf(files.lines, "service"),
    ...cellsOf(files.tickets, "service"),
  ],
  domains: [...cellsOf(files.domains, "id"), ...cellsOf(files.lines, "domain")],
  invoices: [
    ...cellsOf(files.invoices, "id"),
    ...cellsOf(files.lines, "invoice"),
    ...cellsOf(files.payments, "invoice"),
  ],
  payments: cellsOf(files.payments, "id"),
  tickets: [...cellsOf(files.tickets, "id"), ...cellsOf(files.messages, "ticket")],
  messages: cellsOf(files.messages, "id"),
});

/** The records of a table by their IDs. */
const byId = <A extends { readonly id: string }>(records: ReadonlyArray<A>): ReadonlyMap<string, A> =>
  new Map(Array.map(records, (record) => [record.id, record] as const));

/** What the operator has set up that records of another system can be told to be. */
const things = Effect.gen(function* () {
  const { read } = yield* Database;
  const { translate } = yield* officeWording;
  /** The operator's own language comes first. */
  const translations = (name: Translated): ReadonlyArray<string> => [
    translate(name),
    ...Array.filterMap(Language.literals, (language) => Result.fromNullishOr(name[language], Function.constVoid)),
  ];
  const groups = yield* read
    .select({ id: tables.customerGroups.id, name: tables.customerGroups.name })
    .from(tables.customerGroups);
  const products = yield* read.query.products.findMany({ columns: { id: true, slug: true, name: true, module: true } });
  const servers = yield* read.query.servers.findMany({
    columns: { id: true, name: true, hostname: true, module: true },
  });
  const departments = yield* read.query.departments.findMany({ columns: { id: true, name: true, email: true } });
  const statuses = yield* read.query.ticketStatuses.findMany({ columns: { id: true, name: true, meaning: true } });
  const admins = yield* read.query.admins.findMany({ columns: { id: true, name: true, email: true } });
  const currencies = yield* read.query.currencies.findMany({
    columns: { code: true, decimals: true, isDefault: true },
  });
  const extensions = yield* read.query.tlds.findMany({ columns: { tld: true } });
  // Records refer to the drivers that the database knows, and it knows those of every plugin that is there.
  const registrars = yield* read.select({ name: tables.registrars.name }).from(tables.registrars);
  const gateways = yield* read.select({ name: tables.gateways.name }).from(tables.gateways);
  return {
    group: withNames(groups, ({ name }) => [name]),
    product: withNames(products, ({ name, slug }) => [...translations(name), ...Array.fromNullishOr(slug)]),
    server: withNames(servers, ({ hostname, name }) => [name, hostname]),
    department: withNames(departments, ({ email, name }) => [...translations(name), ...Array.fromNullishOr(email)]),
    status: withNames(statuses, ({ id, name }) => [...translations(name), id]),
    admin: withNames(admins, ({ email, name }) => [name, email]),
    currency: withNames(currencies, ({ code }) => [code]),
    extension: withNames(extensions, ({ tld }) => [tld]),
    registrar: withNames(Array.map(registrars, Struct.get("name")), (name) => [name]),
    gateway: withNames(Array.map(gateways, Struct.get("name")), (name) => [name]),
  };
});

const catalog = Effect.map(things, (all) => ({
  group: byName(all.group),
  product: byName(all.product),
  server: byName(all.server),
  department: byName(all.department),
  status: byName(all.status),
  admin: byName(all.admin),
  currency: byName(all.currency),
  /** That of customers of whom no currency is told. */
  ownCurrency: Array.findFirst(Array.map(all.currency, Struct.get("one")), Struct.get("isDefault")),
  extension: byName(all.extension),
  registrar: byName(all.registrar),
  gateway: byName(all.gateway),
}));

/** What each is called that has a name of its own: the first that nothing else of its kind has. */
const ownNames = (all: ReadonlyArray<Named<unknown>>): ReadonlyArray<string> => {
  const found = meanings(all);
  const isOwn = (name: string) => Option.isSome(Option.flatten(Record.get(found, folded(name))));
  return Array.filterMap(all, ({ names: those }) =>
    Result.fromOption(Array.findFirst(those, isOwn), Function.constVoid),
  );
};

/** The names by which files can name what is here. */
export const names = Effect.map(things, (all): ImportNames =>
  Record.map(Struct.omit(all, ["extension"]), ownNames),
).pipe(Effect.withSpan("Ground.names"));

/** What became of a record of the other system with an earlier import. */
export interface Origin {
  readonly recordId: string;
  readonly customerId: CustomerId | null;
  readonly digest: string;
}

/** What the records of the files became with earlier imports, by their names. */
const originsOf = Effect.fnUntraced(function* (source: string, files: Tables) {
  const { read } = yield* Database;
  const named = namedIn(files);
  const { origins } = tables;
  const found = yield* Effect.forEach(ImportKind.literals, (kind) =>
    read
      .select()
      .from(origins)
      .where(and(eq(origins.source, source), eq(origins.kind, kind), oneOf(origins.foreignId, named[kind]))),
  );
  return new Map(
    Array.map(Array.flatten(found), (origin) => [originName(origin.kind, origin.foreignId), origin] as const),
  );
});

/** The records of this kind that came before. */
const recordsOf = (before: ReadonlyMap<string, typeof tables.origins.$inferSelect>, kind: ImportKind) =>
  Array.filterMap(Array.fromIterable(before.values()), (origin) =>
    origin.kind === kind ? Result.succeed(origin.recordId) : Result.failVoid,
  );

/** What two values are called together, where only both of them are there once. */
export const pair = (first: string, second: string): string => `${first} ${second}`;

const only = <A>(values: ReadonlyArray<A>): ReadonlySet<A> => new Set(values);

/**
 * Accounts here, and whether each came from this source before. It asks one table at a time: right after an import the
 * database knows too little of what is in it to join that well, and would go through all of it for each account.
 */
const accountsBy = Effect.fnUntraced(function* (source: string, column: "email" | "ownerId", values: Iterable<string>) {
  const { read } = yield* Database;
  const { customers, origins } = tables;
  const found = yield* read
    .select({ id: customers.id, email: customers.email, ownerId: customers.ownerId })
    .from(customers)
    .where(oneOf(customers[column], values, column === "email" ? "text" : "uuid"));
  const came = yield* read
    .select({ id: origins.recordId })
    .from(origins)
    .where(
      and(
        eq(origins.source, source),
        eq(origins.kind, "customers"),
        oneOf(origins.recordId, Array.map(found, Struct.get("id")), "uuid"),
      ),
    );
  const isBrought = only<string>(Array.map(came, Struct.get("id")));
  return Array.map(found, (account) => ({ ...account, isBrought: isBrought.has(account.id) }));
});

/** What has to be the only one of its name, and is here already. */
const takenBy = Effect.fnUntraced(function* (source: string, files: Tables, customers: ReadonlyArray<string>) {
  const { read } = yield* Database;
  const { contacts, domains, invoices, services, ticketAliases, tickets, transactions } = tables;
  const numbers = cellsOf(files.tickets, "number");
  return yield* Effect.all({
    emails: Effect.map(
      accountsBy(source, "email", Array.map(readIn(files.customers), Struct.get("email"))),
      Array.filterMap(({ email: name, isBrought }) => (isBrought ? Result.failVoid : Result.succeed({ name }))),
    ),
    contacts: read
      .select({ customerId: contacts.customerId, email: contacts.email })
      .from(contacts)
      .where(oneOf(contacts.customerId, customers, "uuid")),
    domains: read
      .select({ name: domains.name })
      .from(domains)
      .where(
        and(
          oneOf(domains.name, Array.map(readIn(files.domains), Struct.get("name"))),
          inArray(domains.status, OpenDomainStatus.literals),
        ),
      ),
    accounts: read
      .select({ serverId: services.serverId, username: services.username, customerId: services.customerId })
      .from(services)
      .where(
        and(
          isNotNull(services.serverId),
          oneOf(services.username, cellsOf(files.services, "username")),
          inArray(services.status, OpenServiceStatus.literals),
        ),
      ),
    numbers: read
      .select({ name: invoices.number })
      .from(invoices)
      .where(oneOf(invoices.number, [...cellsOf(files.invoices, "number"), ...cellsOf(files.invoices, "proforma")])),
    proformas: read
      .select({ name: invoices.proforma })
      .from(invoices)
      .where(oneOf(invoices.proforma, cellsOf(files.invoices, "proforma"))),
    payments: read
      .select({ gateway: transactions.gateway, reference: transactions.reference })
      .from(transactions)
      .where(and(eq(transactions.isPast, false), oneOf(transactions.reference, cellsOf(files.payments, "reference")))),
    tickets: read.select({ name: tickets.number }).from(tickets).where(oneOf(tickets.number, numbers)),
    aliases: read
      .select({ name: ticketAliases.number })
      .from(ticketAliases)
      .where(oneOf(ticketAliases.number, numbers)),
  });
});

/** Those who sign in with an address that the files name. */
const peopleOf = Effect.fnUntraced(function* (source: string, files: Tables) {
  const { read } = yield* Database;
  const emails = Array.map(readIn(files.customers), ({ email, ownerEmail = email }) => ownerEmail);
  const found = yield* read.query.users.findMany({
    ...Logins.proof,
    where: { RAW: (user) => oneOf(user.email, emails) },
  });
  const accounts = yield* accountsBy(source, "ownerId", Array.map(found, Struct.get("id")));
  const isBrought = only(Array.map(Array.filter(accounts, Struct.get("isBrought")), Struct.get("ownerId")));
  return new Map(
    Array.map(
      found,
      (user) => [user.email, { id: user.id, isTheirs: Logins.isProven(user) || isBrought.has(user.id) }] as const,
    ),
  );
});

/** Reads all that the check of some files needs to know. */
export const survey = Effect.fn("Ground.survey")(function* (source: string, files: Tables) {
  const { read } = yield* Database;
  const { customers, domains, invoices, services, tickets } = tables;
  const before = yield* originsOf(source, files);
  const owners = Array.filterMap(Array.fromIterable(before.values()), ({ customerId }) =>
    Result.fromNullishOr(customerId, Function.constVoid),
  );
  const [accounts, running, held, billed, asked] = yield* Effect.all([
    read
      .select()
      .from(customers)
      .where(oneOf(customers.id, owners, "uuid")),
    read
      .select()
      .from(services)
      .where(oneOf(services.id, recordsOf(before, "services"), "uuid")),
    read
      .select()
      .from(domains)
      .where(oneOf(domains.id, recordsOf(before, "domains"), "uuid")),
    read
      .select()
      .from(invoices)
      .where(oneOf(invoices.id, recordsOf(before, "invoices"), "uuid")),
    read
      .select()
      .from(tickets)
      .where(oneOf(tickets.id, recordsOf(before, "tickets"), "uuid")),
  ]);
  return {
    before,
    catalog: yield* catalog,
    people: yield* peopleOf(source, files),
    taken: yield* takenBy(source, files, owners),
    customers: byId(accounts),
    services: byId(running),
    domains: byId(held),
    invoices: byId(billed),
    tickets: byId(asked),
  };
});

/** What it has read. */
export interface Ground extends Effect.Success<ReturnType<typeof survey>> {}
