/** Finds what staff look for among all records, as far as they may see them. */
import { and, inArray, type SQL, sql } from "drizzle-orm";
import type { AnyPgTable, PgColumn } from "drizzle-orm/pg-core";
import { Array, Effect, HashMap, Option, Order, Schema, Stream, String, Struct } from "effect";

import { contactName } from "#domain/Accounts";
import {
  ContactId,
  CustomerId,
  DomainId,
  InvoiceId,
  MistakeId,
  OrderId,
  PayMethodId,
  ProjectId,
  QuoteId,
  ServerId,
  ServiceId,
  TicketId,
  TransactionId,
} from "#domain/Ids";
import { type Related, RelatedKind } from "#domain/Matter";
import { grants } from "#domain/Permission";
import { type Found, type Hit, HitKind, isEnough, needsOfHit, type Search } from "#domain/Search";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { closeness, matching, searchable } from "./database/Search.ts";
import { asked } from "./Operation.ts";
import * as Projects from "./Projects.ts";
import { ofCustomer, ofInvoice, ofName, ofOrder, ofProduct, serviceName } from "./Reference.ts";
import { self } from "./Staff.ts";
import * as Support from "./Support.ts";

const {
  contacts,
  customers,
  domains,
  invoices,
  mistakes,
  orders,
  payMethods,
  projects,
  quotes,
  servers,
  services,
  tickets,
  transactions,
} = tables;

type Ids = ReadonlyArray<string>;
type Hits<H extends Hit> = ReadonlyArray<readonly [id: string, hit: H]>;

/** Where the records of a kind are, what they are found by, and how those that were found are read. */
interface Place<H extends Hit, E, R> {
  readonly table: AnyPgTable & { readonly id: PgColumn };
  readonly text: SQL;
  /** Which of them someone sees who may see the kind. Without it, that is all of them. */
  readonly isSeen?: Effect.Effect<SQL | undefined, E, R>;
  readonly load: (ids: Ids) => Effect.Effect<Hits<H>, E, R>;
}
const place = <H extends Hit, E, R>(where: Place<H, E, R>) => where;

/** Where each kind is looked for. */
export const places = {
  Customer: place({
    table: customers,
    text: searchable.customer(customers),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.customers.findMany({
        where: { id: { in: Array.map(ids, (id) => CustomerId.make(id)) } },
        columns: { ...ofName.columns, company: true, email: true, status: true },
        with: ofName.with,
      });
      // An erased account is nobody to find.
      return Array.flatMap(found, ({ company, email, status, ...customer }): Hits<Hit> =>
        email === null || status === "erased"
          ? []
          : [[customer.id, { _tag: "Customer", customer, company, email, status }]],
      );
    }),
  }),
  Contact: place({
    table: contacts,
    text: searchable.contact(contacts),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.contacts.findMany({
        where: { id: { in: Array.map(ids, (id) => ContactId.make(id)) } },
        columns: { id: true, name: true, email: true },
        with: { customer: ofName },
      });
      return Array.map(found, (contact) => [contact.id, { _tag: "Contact", ...contact, name: contactName(contact) }]);
    }),
  }),
  Service: place({
    table: services,
    text: searchable.service(services),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.services.findMany({
        where: { id: { in: Array.map(ids, (id) => ServiceId.make(id)) } },
        columns: { id: true, domain: true, custom: true, status: true },
        with: { product: ofProduct, customer: ofName },
      });
      return Array.map(found, ({ customer, status, ...service }) => [
        service.id,
        { _tag: "Service", service: serviceName(service), status, customer },
      ]);
    }),
  }),
  Domain: place({
    table: domains,
    text: searchable.domain(domains),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.domains.findMany({
        where: { id: { in: Array.map(ids, (id) => DomainId.make(id)) } },
        columns: { id: true, name: true, status: true },
        with: { customer: ofName },
      });
      return Array.map(found, (domain) => [domain.id, { _tag: "Domain", ...domain }]);
    }),
  }),
  Invoice: place({
    table: invoices,
    text: searchable.invoice(invoices),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.invoices.findMany({
        where: { id: { in: Array.map(ids, (id) => InvoiceId.make(id)) } },
        columns: { ...ofInvoice.columns, total: true },
        with: { customer: ofCustomer },
      });
      return Array.map(found, ({ customer: { money: currency, ...customer }, total, ...invoice }) => [
        invoice.id,
        { _tag: "Invoice", invoice, total: { amount: total, currency }, customer },
      ]);
    }),
  }),
  Order: place({
    table: orders,
    text: searchable.order(orders),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.orders.findMany({
        where: { id: { in: Array.map(ids, (id) => OrderId.make(id)) } },
        columns: { ...ofOrder.columns, status: true },
        with: { customer: ofName },
      });
      return Array.map(found, ({ customer, status, ...order }) => [
        order.id,
        { _tag: "Order", order, status, customer },
      ]);
    }),
  }),
  Quote: place({
    table: quotes,
    text: searchable.quote(quotes),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.quotes.findMany({
        where: { id: { in: Array.map(ids, (id) => QuoteId.make(id)) } },
        columns: { id: true, number: true, subject: true, stage: true, prospect: true },
        with: { customer: { columns: { name: true } } },
      });
      return Array.map(found, ({ customer, prospect, ...quote }) => [
        quote.id,
        { _tag: "Quote", ...quote, recipient: customer?.name ?? prospect?.name ?? "" },
      ]);
    }),
  }),
  Ticket: place({
    table: tickets,
    text: searchable.ticket(tickets),
    isSeen: Support.isSeen,
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.tickets.findMany({
        where: { id: { in: Array.map(ids, (id) => TicketId.make(id)) } },
        columns: { id: true, number: true, subject: true, guestName: true },
        with: { customer: { columns: { name: true } }, state: Support.state },
      });
      return Array.map(found, ({ customer, guestName, state: status, ...ticket }) => [
        ticket.id,
        { _tag: "Ticket", ...ticket, status, requester: customer?.name ?? guestName ?? "" },
      ]);
    }),
  }),
  Project: place({
    table: projects,
    text: searchable.project(projects),
    isSeen: Projects.isSeen,
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.projects.findMany({
        where: { id: { in: Array.map(ids, (id) => ProjectId.make(id)) } },
        columns: { id: true, title: true },
        with: { customer: ofName, state: Projects.state },
      });
      return Array.map(found, ({ state: status, ...project }) => [project.id, { _tag: "Project", ...project, status }]);
    }),
  }),
  Server: place({
    table: servers,
    text: searchable.server(servers),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.servers.findMany({
        where: { id: { in: Array.map(ids, (id) => ServerId.make(id)) } },
        columns: { id: true, name: true, hostname: true },
      });
      return Array.map(found, (server) => [server.id, { _tag: "Server", ...server }]);
    }),
  }),
  Payment: place({
    table: transactions,
    text: searchable.transaction(transactions),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.transactions.findMany({
        where: { id: { in: Array.map(ids, (id) => TransactionId.make(id)) } },
        columns: { id: true, reference: true, amount: true },
        with: { customer: ofCustomer },
      });
      return Array.map(found, ({ amount, customer: { money: currency, ...customer }, id, reference }) => [
        id,
        { _tag: "Payment", id, reference, amount: { amount, currency }, customer },
      ]);
    }),
  }),
  Card: place({
    table: payMethods,
    text: searchable.payMethod(payMethods),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.payMethods.findMany({
        where: { id: { in: Array.map(ids, (id) => PayMethodId.make(id)) } },
        columns: { id: true, label: true },
        with: { customer: ofName },
      });
      return Array.map(found, ({ id, ...card }) => [id, { _tag: "Card", ...card }]);
    }),
  }),
  Mistake: place({
    table: mistakes,
    text: searchable.mistake(mistakes),
    load: Effect.fnUntraced(function* (ids) {
      const { read } = yield* Database;
      const found = yield* read.query.mistakes.findMany({
        where: { id: { in: Array.map(ids, (id) => MistakeId.make(id)) } },
      });
      return Array.map(found, (mistake) => [mistake.id, { _tag: "Mistake", ...mistake }]);
    }),
  }),
};

/** Which records of a kind the one who asks sees, if not all of them. */
const seenOf = (kind: HitKind) => {
  const where = places[kind];
  return "isSeen" in where && where.isSeen !== undefined ? where.isSeen : Effect.undefined;
};

/** Shows some records of a kind by their IDs, as far as the one who asks may see them. */
export const shown = Effect.fn("Search.shown")(function* (kind: HitKind, ids: Ids) {
  const { permissions } = yield* self;
  if (Array.isReadonlyArrayEmpty(ids) || !grants(permissions, needsOfHit[kind])) return HashMap.empty<string, Hit>();
  const { read } = yield* Database;
  const { load, table } = places[kind];
  const isSeen = yield* seenOf(kind);
  const seen =
    isSeen === undefined
      ? ids
      : Array.map(
          yield* read
            .select({ id: sql<string>`${table.id}` })
            .from(table)
            .where(and(inArray(table.id, [...ids]), isSeen)),
          Struct.get("id"),
        );
  return HashMap.fromIterable<string, Hit>(yield* load(seen));
});

/** The same for records of any kind. */
export const shownAll = Effect.fn("Search.shownAll")(function* (related: ReadonlyArray<Related>) {
  const groups = Array.groupBy(related, ({ _tag }) => _tag);
  const found = yield* Effect.forEach(
    RelatedKind.literals,
    (kind) => shown(kind, Array.dedupe(Array.map(groups[kind] ?? [], ({ id }) => id))),
    { concurrency: 3 },
  );
  return Array.reduce(found, HashMap.empty<string, Hit>(), (all, some) => HashMap.union(all, some));
});

/** A record that the one who asks may see. It is not there for anybody else. */
export const record = Effect.fn("Search.record")(function* (kind: RelatedKind, id: string) {
  return yield* asked(Effect.map(shown(kind, [id]), (found) => Option.getOrUndefined(HashMap.get(found, id))));
});

/** The same for what something else says that it is about. */
export const see = ({ _tag, id }: Related) => record(_tag, id);

const Candidate = Schema.Struct({ kind: HitKind, id: Schema.String, closeness: Schema.Int });
const decode = Schema.decodeUnknownEffect(Candidate);

/** Whoever looks for what half of all records have does not need the best of them all, but an answer. */
const most = 1000;

/** The best of each kind, in one query, as it is asked again with every letter. */
const best = Effect.fnUntraced(function* (search: string, each: number, kinds: ReadonlyArray<HitKind>) {
  const { stream } = yield* Database;
  const queries = yield* Effect.forEach(
    kinds,
    Effect.fnUntraced(function* (kind) {
      const { table, text } = places[kind];
      const isMeant = and(matching(search, text), yield* seenOf(kind));
      return sql`(select ${kind}::text as kind, id, closeness from (
      select ${table.id} as id, ${closeness(search, text)} as closeness from ${table} where ${isMeant} limit ${most}
    ) as candidates order by closeness, id desc limit ${each + 1})`;
    }),
  );
  const rows = yield* Stream.runCollect(stream(sql.join(queries, sql` union all `)));
  return yield* Effect.orDie(Effect.forEach(rows, (row) => decode(row)));
});

/** The kinds that are only looked for with what can be theirs, as numbers are in everything. */
const forms: Partial<Readonly<Record<HitKind, RegExp>>> = {
  /** The last four digits of a card are all that wsctl knows of its number. */
  Card: /^\d{4}$/u,
  /** A code, or the trace that begins with it. */
  Mistake: /^[\da-f]{8}(?:[\da-f]{24})?$/iu,
};

export const find = Effect.fn("Search.find")(function* ({ each = 20, q }: Search) {
  const { permissions } = yield* self;
  const search = String.trim(q);
  if (!isEnough(search)) return [];
  const kinds = Array.filter(
    HitKind.literals,
    (kind) => grants(permissions, needsOfHit[kind]) && forms[kind]?.test(search) !== false,
  );
  if (Array.isReadonlyArrayEmpty(kinds)) return [];
  const candidates = yield* best(search, each, kinds);
  const groups = Array.flatMap(kinds, (kind) => {
    const own = Array.filter(candidates, (one) => one.kind === kind);
    return Option.match(Array.head(own), {
      onNone: () => [],
      onSome: ({ closeness: nearest }) => [{ kind, nearest, ids: Array.map(own, Struct.get("id")) }],
    });
  });
  return yield* Effect.forEach(
    Array.sort(
      groups,
      Order.mapInput(Order.Number, ({ nearest }: { readonly nearest: number }) => nearest),
    ),
    Effect.fnUntraced(function* ({ ids, kind }) {
      const wanted = Array.take(ids, each);
      const loaded = HashMap.fromIterable<string, Hit>(yield* places[kind].load(wanted));
      const entries = Array.getSomes(Array.map(wanted, (id) => HashMap.get(loaded, id)));
      return { kind, entries, isLast: ids.length <= each };
    }),
    { concurrency: 3 },
  ) satisfies Effect.Effect<Found, unknown, unknown>;
});
