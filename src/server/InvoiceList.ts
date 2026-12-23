/** The invoices of all customers, in the order that staff ask for, and what they come to. */
import { and, eq, exists, gte, ilike, inArray, isNotNull, lt, lte, or, type SQL, sql } from "drizzle-orm";
import { Array, Effect, HashMap, Number, Option, Result, Schema, String, Struct } from "effect";

import { addDays, type CalendarDate } from "#domain/CalendarDate";
import {
  InvoiceOrder,
  InvoiceShelf,
  type InvoiceSums,
  type InvoiceSumsFilter,
  type StaffInvoiceFilter,
} from "#domain/Invoices";
import { size } from "#domain/Page";

import * as Ahead from "./Ahead.ts";
import { entryOf } from "./Billing.ts";
import { Database } from "./database/Database.ts";
import { ordered } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { containing, matching, searchable } from "./database/Search.ts";
import { Office } from "./Operation.ts";

const { allocations, currencies, customerGroups, customers, invoices, transactions } = tables;

const open = sql`(${invoices.payable} - ${invoices.paid} - ${invoices.credit})`;

/** Which invoices are in each part of the list. */
const shelves = (today: CalendarDate): Readonly<Record<InvoiceShelf, SQL | undefined>> => {
  const isUnpaid = eq(invoices.status, "unpaid");
  return {
    unpaid: isUnpaid,
    overdue: and(isUnpaid, lt(invoices.dueOn, today)),
    held: and(isUnpaid, isNotNull(invoices.hold)),
    draft: eq(invoices.status, "draft"),
  };
};

/** How people write an amount, with one of the usual signs before its decimals. */
const amount = /^(\d{1,15})(?:[.,](\d{1,3}))?$/;

/** The invoices that say or are still owed exactly what someone has typed, in whatever currency. */
const coming = (search: string): SQL | undefined => {
  const [text, whole = "", fraction = "0"] = amount.exec(String.trim(search)) ?? [];
  const units = sql`${`${whole}.${fraction}`}::numeric * 10::numeric ^ ${currencies.decimals}`;
  return text === undefined ? undefined : sql`${units} in (${invoices.total}, ${invoices.payable}, ${open})`;
};

const counted = (condition: SQL | undefined) => sql<number>`(count(*) filter (where ${condition}))::int`;

const isShelf = Schema.is(InvoiceShelf);

/** The invoices of a status, or of a part of the list. */
const being = (status: InvoiceSumsFilter["status"], today: CalendarDate): SQL | undefined =>
  status === undefined ? undefined : isShelf(status) ? shelves(today)[status] : eq(invoices.status, status);

/** The condition that a filter makes, but for the status. */
const meant = Effect.fnUntraced(function* (filter: InvoiceSumsFilter) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { currency, customerId, gateway, issuedFrom, issuedUntil, lateBy, search } = filter;
  const paidWith = (name: string) =>
    exists(
      read
        .select({ one: sql`1` })
        .from(allocations)
        .innerJoin(transactions, eq(transactions.id, allocations.transactionId))
        .where(and(eq(allocations.invoiceId, invoices.id), eq(transactions.gateway, name))),
    );
  // Numbers and names are each looked up in an index of their own.
  const found = (text: string) =>
    or(
      inArray(
        invoices.id,
        read
          .select({ id: invoices.id })
          .from(invoices)
          .where(matching(text, searchable.invoice(invoices))),
      ),
      ilike(invoices.proforma, containing(text)),
      inArray(
        invoices.customerId,
        read
          .select({ id: customers.id })
          .from(customers)
          .where(matching(text, searchable.customer(customers))),
      ),
      coming(text),
    );
  return and(
    customerId === undefined ? undefined : eq(invoices.customerId, customerId),
    issuedFrom === undefined ? undefined : gte(invoices.issuedOn, issuedFrom),
    issuedUntil === undefined ? undefined : lte(invoices.issuedOn, issuedUntil),
    lateBy === undefined ? undefined : lte(invoices.dueOn, addDays(today, -lateBy)),
    gateway === undefined ? undefined : or(eq(invoices.gateway, gateway), paidWith(gateway)),
    currency === undefined ? undefined : eq(customers.currency, currency),
    search === undefined || search === "" ? undefined : found(search),
  );
});

/** The invoices that match, in the order that staff ask for. */
export const list = Effect.fn("InvoiceList.list")(function* (filter: StaffInvoiceFilter) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  // Amounts of several currencies are compared by what they are worth in the one of the operator.
  const worth = (value: SQL) => sql`${value} / 10 ^ ${currencies.decimals} / ${currencies.rate}`;
  const days = (day: typeof invoices.dueOn) => sql`${day} - date '2000-01-01'`;
  const order = ordered(InvoiceOrder, filter, invoices.id, {
    number: null,
    issuedOn: days(invoices.issuedOn),
    dueOn: days(invoices.dueOn),
    total: worth(sql`${invoices.total}`),
    balance: worth(sql`case when ${invoices.status} = 'unpaid' then ${open} else 0 end`),
  });
  const found = yield* read
    .select({
      ...Struct.pick(invoices, ["id", "number", "status", "hold", "issuedOn", "dueOn", "isFinal"]),
      ...Struct.pick(invoices, ["total", "payable", "paid", "credit"]),
      customerId: customers.id,
      name: customers.name,
      group: { name: customerGroups.name, hue: customerGroups.hue },
      money: { code: currencies.code, decimals: currencies.decimals },
      place: order.place,
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId))
    .where(and(order.where, yield* meant(filter), being(filter.status, today)))
    .orderBy(...order.orderBy)
    .limit(size + 1);
  const { entries, next } = order.partOf(found);
  const ahead = yield* Ahead.of(Array.map(entries, Struct.get("id")));
  return {
    entries: Array.map(entries, ({ customerId, group, money, name, ...invoice }) => ({
      ...entryOf({ ...invoice, customer: { id: customerId, name, group, money } }),
      ...Option.getOrElse(HashMap.get(ahead, invoice.id), () => ({ way: null, next: null })),
    })),
    next,
  };
});

/** How many invoices are in each part of the list, and what is owed for those that match. */
export const sums = Effect.fn("InvoiceList.sums")(function* (filter: InvoiceSumsFilter) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const shelf = shelves(today);
  const found = yield* read
    .select({
      currency: { code: currencies.code, decimals: currencies.decimals },
      all: sql<number>`count(*)::int`,
      unpaid: counted(shelf.unpaid),
      overdue: counted(shelf.overdue),
      held: counted(shelf.held),
      draft: counted(shelf.draft),
      owed: sql`coalesce(sum(${open}) filter (where ${and(shelf.unpaid, being(filter.status, today))}), 0)`.mapWith(
        invoices.payable,
      ),
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(yield* meant(filter))
    .groupBy(currencies.code)
    .orderBy(currencies.code);
  const added = (part: InvoiceShelf | "all") => Number.sumAll(Array.map(found, Struct.get(part)));
  return {
    counts: {
      all: added("all"),
      unpaid: added("unpaid"),
      overdue: added("overdue"),
      held: added("held"),
      draft: added("draft"),
    },
    owed: Array.filterMap(found, ({ currency, owed }) =>
      owed === 0 ? Result.failVoid : Result.succeed({ amount: owed, currency }),
    ),
  } satisfies InvoiceSums;
});
