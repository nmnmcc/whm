/**
 * Writes what was judged, in the order in which it needs each other and a few hundred records at a time. What has rules
 * of its own in the database goes the way that everything goes there: an invoice is a draft until it has its lines.
 */
import { and, eq, max, ne, sql } from "drizzle-orm";
import { Array, Effect, Function, Result, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CalendarDate } from "#domain/CalendarDate";
import type { CreditReason } from "#domain/Credit";
import type { CustomerId } from "#domain/Ids";
import type { ImportKind } from "#domain/Imports";

import { Writer } from "../database/Database.ts";
import * as tables from "../database/schema/index.ts";
import * as GuestKeys from "../GuestKeys.ts";
import { first, known } from "../Operation.ts";
import { Vault } from "../security/Vault.ts";
import * as Support from "../Support.ts";
import * as TicketStatuses from "../TicketStatuses.ts";
import { oneOf } from "./Ground.ts";
import type { Domains, Services } from "./Holdings.ts";
import type { Moneys } from "./Money.ts";
import { noonOf, type Passed } from "./Passing.ts";
import type { Contacts, Customers } from "./People.ts";
import type { Conversations } from "./Tickets.ts";

/** What is billed regularly. */
const held = { services: tables.services, domains: tables.domains };

/** Everything that comes with an import. */
export interface Judged {
  readonly customers: Customers;
  readonly contacts: Contacts;
  readonly services: Services;
  readonly domains: Domains;
  readonly money: Moneys;
  readonly conversations: Conversations;
}

/** So many records at once stay below the number of parameters that a statement can have. */
const atOnce = 500;

/** Writes a few records at a time, and nothing if there are none. */
const inParts = <A, E, R>(
  rows: ReadonlyArray<A>,
  write: (some: Array.NonEmptyArray<A>) => Effect.Effect<unknown, E, R>,
): Effect.Effect<void, E, R> => Effect.forEach(Array.chunksOf(rows, atOnce), write, { discard: true });

/** Why there is credit that comes. The books of the operator leave it out by that. */
const imported: CreditReason = { _tag: "Imported" };

const valuesOf = <A>({ coming }: Pick<Passed<A>, "coming">): ReadonlyArray<A> =>
  Array.map(coming, ({ value }) => value);

const people = Effect.fnUntraced(function* ({ contacts, customers }: Judged) {
  const writer = yield* Writer;
  const { contacts: contactRows, creditEntries, customerNotes, customers: customerRows, users } = tables;
  const accounts = valuesOf(customers);
  yield* inParts(customers.users, (some) => writer.insert(users).values(some));
  yield* inParts(accounts, (some) => writer.insert(customerRows).values(Array.map(some, ({ customer }) => customer)));
  yield* inParts(
    Array.flatMap(accounts, ({ customer, notes }) =>
      notes === undefined ? [] : [{ customerId: customer.id, text: notes, sticky: false }],
    ),
    (some) => writer.insert(customerNotes).values(some),
  );
  yield* inParts(
    Array.flatMap(accounts, ({ credit, customer }) =>
      credit === 0 ? [] : [{ customerId: customer.id, amount: credit, reason: imported }],
    ),
    (some) => writer.insert(creditEntries).values(some),
  );
  yield* inParts(valuesOf(contacts), (some) => writer.insert(contactRows).values(some));
});

const holdings = Effect.fnUntraced(function* ({ domains, services }: Judged) {
  const writer = yield* Writer;
  const vault = yield* Vault;
  const sealed = yield* Effect.forEach(valuesOf(services), ({ password, service }) =>
    Effect.map(password === undefined ? Effect.succeed(null) : vault.seal("service", password), (secret) => ({
      ...service,
      password: secret,
    })),
  );
  yield* inParts(sealed, (some) => writer.insert(tables.services).values(some));
  yield* inParts(valuesOf(domains), (some) => writer.insert(tables.domains).values(some));
});

/** A column of values for a statement that changes each row by its own. */
const column = (values: ReadonlyArray<string | null>, type: "date" | "text" | "uuid") =>
  sql`${sql.param([...values])}::${sql.raw(type)}[]`;

/** Invoices with their lines. Each gets its number once its lines are there, and then goes on to where it stood. */
const invoices = Effect.fnUntraced(function* ({ money: { billing, invoices: judged } }: Judged) {
  const writer = yield* Writer;
  const { invoiceItems, invoices: rows } = tables;
  const billed = Array.map(valuesOf(judged), ({ invoice }) => invoice);
  const begin = { status: "draft", number: null, proforma: null, paidOn: null } as const;
  yield* inParts(billed, (some) =>
    writer.insert(rows).values(Array.map(some, (invoice) => ({ ...invoice, ...begin }))),
  );
  yield* inParts(billing.items, (some) => writer.insert(invoiceItems).values(some));
  yield* inParts(billed, (some) => {
    const given = sql`unnest(
      ${column(Array.map(some, Struct.get("id")), "uuid")}, ${column(Array.map(some, Struct.get("number")), "text")},
      ${column(Array.map(some, Struct.get("proforma")), "text")}, ${column(Array.map(some, Struct.get("status")), "text")},
      ${column(Array.map(some, Struct.get("paidOn")), "date")}
    ) as given(id, number, proforma, status, paid_on)`;
    const isGiven = eq(rows.id, sql`given.id`);
    const issued = writer
      .update(rows)
      .set({
        status: sql`case when given.number is null then 'cancelled' else 'unpaid' end::invoice_status`,
        number: sql`given.number`,
        proforma: sql`given.proforma`,
        dueAsIssued: sql`case when given.number is distinct from given.proforma then ${rows.dueOn} end`,
      })
      .from(given)
      .where(isGiven);
    const paid = writer
      .update(rows)
      .set({ status: "paid", paidOn: sql`given.paid_on` })
      .from(given)
      .where(and(isGiven, sql`given.status in ('paid', 'refunded')`));
    const withdrawn = writer
      .update(rows)
      .set({ status: sql`given.status::invoice_status` })
      .from(given)
      .where(and(isGiven, sql`given.status in ('cancelled', 'refunded')`, ne(rows.status, "cancelled")));
    return Effect.all([issued, paid, withdrawn], { discard: true });
  });
  const until = (kind: keyof typeof held) => (days: Array.NonEmptyArray<readonly [string, CalendarDate]>) => {
    const table = held[kind];
    return writer
      .update(table)
      .set({ nextInvoice: sql`given.day` })
      .from(
        sql`unnest(${column(
          Array.map(days, ([id]) => id),
          "uuid",
        )}, ${column(
          Array.map(days, ([, day]) => day),
          "date",
        )}) as given(id, day)`,
      )
      .where(eq(table.id, sql`given.id`));
  };
  yield* inParts(billing.until, until("services"));
  yield* inParts(billing.until, until("domains"));
});

/** Payments before what was paid back of them, and what invoices have got before what they gave back. */
const inTurn = <A extends { readonly amount: Amount.Amount }>(moved: ReadonlyArray<A>): ReadonlyArray<A> => [
  ...Array.filter(moved, ({ amount }) => amount > 0),
  ...Array.filter(moved, ({ amount }) => amount < 0),
];

/** Marks what was paid in the other system after it came as unpaid. */
const settle = Effect.fnUntraced(function* (paid: Moneys["paidNow"]) {
  const writer = yield* Writer;
  const { invoices: rows } = tables;
  yield* writer
    .update(rows)
    .set({ status: "paid", past: "settled", paidOn: sql`given.day` })
    .from(
      sql`unnest(${column(Array.map(paid, Struct.get("id")), "uuid")}, ${column(Array.map(paid, Struct.get("paidOn")), "date")}) as given(id, day)`,
    )
    .where(eq(rows.id, sql`given.id`));
});

/** What the lines of these invoices renew is paid for as long as they say. */
const prolong = Effect.fnUntraced(function* (kind: keyof typeof held, paid: Moneys["paidNow"]) {
  const writer = yield* Writer;
  const { invoiceItems } = tables;
  const table = held[kind];
  const renewed = kind === "services" ? invoiceItems.serviceId : invoiceItems.domainId;
  const lines = writer
    .select({ id: renewed, until: max(invoiceItems.periodEnd).as("until") })
    .from(invoiceItems)
    .where(oneOf(invoiceItems.invoiceId, Array.map(paid, Struct.get("id")), "uuid"))
    .groupBy(renewed)
    .as("lines");
  yield* writer
    .update(table)
    .set({ nextDue: sql`greatest(${table.nextDue}, ${lines.until})` })
    .from(lines)
    .where(eq(table.id, lines.id));
});

const payments = Effect.fnUntraced(function* ({
  money: { invoices: judged, paidNow, payments: moved, shares },
}: Judged) {
  const writer = yield* Writer;
  const { allocations, creditEntries, transactions } = tables;
  yield* inParts(inTurn(valuesOf(moved)), (some) => writer.insert(transactions).values(some));
  yield* inParts(inTurn(shares), (some) => writer.insert(allocations).values(some));
  const settled = Array.filterMap(valuesOf(judged), ({ credit, invoice }) =>
    credit === 0
      ? Result.failVoid
      : Result.succeed({
          amount: credit,
          customerId: invoice.customerId,
          invoice,
          createdAt: noonOf(invoice.paidOn ?? invoice.issuedOn),
        }),
  );
  yield* inParts(settled, (some) =>
    writer
      .insert(creditEntries)
      .values(Array.map(some, (entry) => ({ ...Struct.omit(entry, ["invoice"]), reason: imported }))),
  );
  yield* inParts(settled, (some) =>
    writer.insert(creditEntries).values(
      Array.map(some, ({ amount, invoice, ...entry }) => ({
        ...entry,
        invoiceId: invoice.id,
        amount: Amount.negate(amount),
        reason: imported,
      })),
    ),
  );
  yield* inParts(paidNow, (some) =>
    Effect.all([settle(some), prolong("services", some), prolong("domains", some)], { discard: true }),
  );
});

const conversations = Effect.fnUntraced(function* ({ conversations: { messages, tickets } }: Judged) {
  const writer = yield* Writer;
  const named = yield* Effect.forEach(valuesOf(tickets), ({ number, ticket }) =>
    Effect.gen(function* () {
      return {
        ...ticket,
        number: number ?? (yield* Support.newNumber),
        accessKey: ticket.customerId === null ? yield* GuestKeys.make : null,
      };
    }),
  );
  yield* inParts(named, (some) => writer.insert(tables.tickets).values(some));
  yield* TicketStatuses.settle();
  const replies = Array.map(valuesOf(messages), ({ reply }) => reply);
  yield* inParts(replies, (some) => writer.insert(tables.ticketReplies).values(some));
  // The others know already who waits for whom.
  const coming = new Set(Array.map(named, ({ id }) => id));
  const older = Array.filter(Array.dedupe(Array.map(replies, ({ ticketId }) => ticketId)), (id) => !coming.has(id));
  yield* Effect.forEach(older, Support.settle, { discard: true });
});

const originsOf = <A>(
  kind: ImportKind,
  { coming }: Pick<Passed<A>, "coming">,
  keep: (value: A) => { readonly id: string; readonly customerId?: CustomerId | null | undefined },
) =>
  Array.map(coming, ({ digest, id: foreignId, value }) => {
    const { customerId = null, id: recordId } = keep(value);
    return { kind, foreignId, digest, recordId, customerId };
  });

/** Writes down everything that comes. */
export const write = Effect.fn("Writing.write")(function* (judged: Judged) {
  yield* people(judged);
  yield* holdings(judged);
  yield* invoices(judged);
  yield* payments(judged);
  yield* conversations(judged);
});

/** Keeps that there was an import, and which record of the other system each new record was. */
export const remember = Effect.fn("Writing.remember")(function* (
  { contacts, conversations: { messages, tickets }, customers, domains, money, services }: Judged,
  done: Pick<typeof tables.imports.$inferInsert, "adminId" | "counts" | "sums"> & { readonly source: string },
) {
  const writer = yield* Writer;
  const { id: importId } = yield* known(first(writer.insert(tables.imports).values(done).returning()));
  const kept = [
    ...originsOf("customers", customers, ({ customer: { id } }) => ({ id, customerId: id })),
    ...originsOf("contacts", contacts, Function.identity),
    ...originsOf("services", services, ({ service }) => service),
    ...originsOf("domains", domains, Function.identity),
    ...originsOf("invoices", money.invoices, ({ invoice }) => invoice),
    ...originsOf("payments", money.payments, Function.identity),
    ...originsOf("tickets", tickets, ({ ticket }) => ticket),
    ...originsOf("messages", messages, ({ customerId, reply: { id } }) => ({ id, customerId })),
  ];
  yield* inParts(kept, (some) =>
    writer.insert(tables.origins).values(Array.map(some, (origin) => ({ ...origin, source: done.source, importId }))),
  );
  return importId;
});
