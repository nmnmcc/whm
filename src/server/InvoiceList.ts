/** The invoices of all customers, in the order that staff ask for, and what they come to. */
import {
  and,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNotNull,
  lt,
  lte,
  or,
  type SQL,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import { Array, Effect, HashMap, Number, Option, Schema, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { addDays, type CalendarDate } from "#domain/CalendarDate";
import {
  InvoiceOrder,
  InvoiceShelf,
  type InvoiceSums,
  type InvoiceSumsFilter,
  type StaffInvoiceEntry,
  type StaffInvoiceFilter,
} from "#domain/Invoices";
import { convert } from "#domain/Money";
import { size } from "#domain/Page";

import * as Ahead from "./Ahead.ts";
import { entryOf } from "./Billing.ts";
import * as Currencies from "./Currencies.ts";
import { Database } from "./database/Database.ts";
import { ordered } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { containing, matching, searchable } from "./database/Search.ts";
import { Office } from "./Operation.ts";

const { allocations, currencies, customerGroups, customers, invoiceItems, invoices, transactions } = tables;

const openOf = ({ credit, paid, payable }: Readonly<Record<"credit" | "paid" | "payable", SQLWrapper>>) =>
  sql`(${payable} - ${paid} - ${credit})`;

/** What is still to be paid for an invoice. */
export const open = openOf(invoices);

/** Which invoices are in each part of the list. */
export const shelves = (today: CalendarDate): Readonly<Record<InvoiceShelf, SQL | undefined>> => {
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

/** Whether an invoice says exactly what someone has typed, or that is still owed for it, in its currency. */
export const comingTo = (
  search: string,
  invoice: Readonly<Record<"credit" | "paid" | "payable" | "total", SQLWrapper>>,
  decimals: SQLWrapper,
): SQL | undefined => {
  const [text, whole = "", fraction = "0"] = amount.exec(String.trim(search)) ?? [];
  const units = sql`${`${whole}.${fraction}`}::numeric * 10::numeric ^ ${decimals}`;
  return text === undefined ? undefined : sql`${units} in (${invoice.total}, ${invoice.payable}, ${openOf(invoice)})`;
};

const counted = (condition: SQL | undefined) => sql<number>`(count(*) filter (where ${condition}))::int`;

const isShelf = Schema.is(InvoiceShelf);

/** The invoices of a status, or of a part of the list. */
const being = (status: InvoiceSumsFilter["status"], today: CalendarDate): SQL | undefined =>
  status === undefined ? undefined : isShelf(status) ? shelves(today)[status] : eq(invoices.status, status);

/** The condition that a filter makes, but for the status. */
export const meant = Effect.fnUntraced(function* (filter: InvoiceSumsFilter) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { currency, customerId, gateway, issuedFrom, issuedUntil, lateBy, search, serviceId } = filter;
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
      comingTo(text, invoices, currencies.decimals),
    );
  return and(
    customerId === undefined ? undefined : eq(invoices.customerId, customerId),
    serviceId === undefined
      ? undefined
      : inArray(
          invoices.id,
          read.select({ id: invoiceItems.invoiceId }).from(invoiceItems).where(eq(invoiceItems.serviceId, serviceId)),
        ),
    issuedFrom === undefined ? undefined : gte(invoices.issuedOn, issuedFrom),
    issuedUntil === undefined ? undefined : lte(invoices.issuedOn, issuedUntil),
    lateBy === undefined ? undefined : lte(invoices.dueOn, addDays(today, -lateBy)),
    gateway === undefined ? undefined : or(eq(invoices.gateway, gateway), paidWith(gateway)),
    currency === undefined ? undefined : eq(customers.currency, currency),
    search === undefined || search === "" ? undefined : found(search),
  );
});

/** Amounts of several currencies are compared by what they are worth in the one of the operator. */
export const worth = (value: SQL) => sql`${value} / 10 ^ ${currencies.decimals} / ${currencies.rate}`;

/** A day as a number, by which a list can be put in order. */
export const dayNumber = (day: SQLWrapper) => sql`${day} - date '2000-01-01'`;

/** What a line of a list says of invoices, each with its place in the order of the list. */
export const lines = (place: SQL<string>) =>
  Effect.map(Database, ({ read }) =>
    read
      .select({
        ...Struct.pick(invoices, ["id", "number", "status", "hold", "issuedOn", "dueOn", "isFinal"]),
        ...Struct.pick(invoices, ["total", "payable", "paid", "credit"]),
        customerId: customers.id,
        name: customers.name,
        group: { name: customerGroups.name, hue: customerGroups.hue },
        money: { code: currencies.code, decimals: currencies.decimals },
        place,
      })
      .from(invoices)
      .innerJoin(customers, eq(customers.id, invoices.customerId))
      .innerJoin(currencies, eq(currencies.code, customers.currency))
      .leftJoin(customerGroups, eq(customerGroups.id, customers.groupId)),
  );
type Line = Omit<Effect.Success<Effect.Success<ReturnType<typeof lines>>>[number], "place">;

/** The lines as staff read them, with what is ahead of those that are unpaid. */
export const written = Effect.fnUntraced(function* (found: ReadonlyArray<Line>) {
  const ahead = yield* Ahead.of(Array.map(found, Struct.get("id")));
  return Array.map(found, ({ customerId, group, money, name, ...invoice }): StaffInvoiceEntry => ({
    ...entryOf({ ...invoice, customer: { id: customerId, name, group, money } }),
    ...Option.getOrElse(HashMap.get(ahead, invoice.id), () => ({ way: null, next: null })),
  }));
});

/** The IDs of the invoices that match, those of the latest first. */
export const idsOf = Effect.fn("InvoiceList.idsOf")(function* (filter: InvoiceSumsFilter, most: number) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  return yield* read
    .select({ id: invoices.id })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(and(yield* meant(filter), being(filter.status, today)))
    .orderBy(desc(invoices.id))
    .limit(most);
});

/** The invoices that match, in the order that staff ask for. */
export const list = Effect.fn("InvoiceList.list")(function* (filter: StaffInvoiceFilter) {
  const { today } = yield* Office;
  const order = ordered(InvoiceOrder, filter, invoices.id, {
    number: null,
    issuedOn: dayNumber(invoices.issuedOn),
    dueOn: dayNumber(invoices.dueOn),
    total: worth(sql`${invoices.total}`),
    balance: worth(sql`case when ${invoices.status} = 'unpaid' then ${open} else 0 end`),
  });
  const found = yield* (yield* lines(order.place))
    .where(and(order.where, yield* meant(filter), being(filter.status, today)))
    .orderBy(...order.orderBy)
    .limit(size + 1);
  const { entries, next } = order.partOf(found);
  return { entries: yield* written(entries), next };
});

/** How many invoices are in each part of the list, and what is owed for those that match. */
export const sums = Effect.fn("InvoiceList.sums")(function* (filter: InvoiceSumsFilter) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const shelf = shelves(today);
  const found = yield* read
    .select({
      currency: { code: currencies.code, decimals: currencies.decimals },
      rate: currencies.rate,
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
  const own = yield* Currencies.standard;
  const owed = Array.filter(found, (each) => each.owed !== 0);
  const added = (part: InvoiceShelf | "all") => Number.sumAll(Array.map(found, Struct.get(part)));
  return {
    counts: {
      all: added("all"),
      unpaid: added("unpaid"),
      overdue: added("overdue"),
      held: added("held"),
      draft: added("draft"),
    },
    owed: Array.map(owed, ({ currency, owed: sum }) => ({ amount: sum, currency })),
    worth: {
      amount: Amount.sumAll(
        Array.map(owed, ({ currency, owed: sum, rate }) => convert(sum, { ...currency, rate }, own)),
      ),
      currency: Struct.pick(own, ["code", "decimals"]),
    },
  } satisfies InvoiceSums;
});
