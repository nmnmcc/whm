/** The invoices of all customers, in the order that staff ask for, and what they come to at a glance. */
import { and, between, eq, exists, gte, ilike, inArray, lt, lte, or, type SQL, sql } from "drizzle-orm";
import { Array, Effect, Schema, String, Struct } from "effect";

import { addDays, addMonths, type CalendarDate } from "#domain/CalendarDate";
import {
  comingDays,
  InvoiceFigure,
  type InvoiceFiguresFilter,
  InvoiceOrder,
  type InvoiceTally,
  type StaffInvoiceFilter,
} from "#domain/Invoices";
import { size } from "#domain/Page";

import { entryOf } from "./Billing.ts";
import { Database } from "./database/Database.ts";
import { ordered } from "./database/Ordered.ts";
import * as tables from "./database/schema/index.ts";
import { containing, matching, searchable } from "./database/Search.ts";
import { Office } from "./Operation.ts";

const { allocations, currencies, customerGroups, customers, invoices, transactions } = tables;

const open = sql`(${invoices.payable} - ${invoices.paid} - ${invoices.credit})`;

/** Which invoices a figure counts, and what it adds up of them. */
const figures = (
  today: CalendarDate,
): Readonly<Record<InvoiceFigure, { readonly where: SQL | undefined; readonly amount: SQL }>> => ({
  overdue: { where: and(eq(invoices.status, "unpaid"), lt(invoices.dueOn, today)), amount: open },
  upcoming: {
    where: and(eq(invoices.status, "unpaid"), between(invoices.dueOn, today, addDays(today, comingDays))),
    amount: open,
  },
  paid_this_month: {
    where: and(eq(invoices.status, "paid"), gte(invoices.paidOn, addMonths(today, 0, 1))),
    amount: sql`${invoices.payable}`,
  },
});

/** How people write an amount, with one of the usual signs before its decimals. */
const amount = /^(\d{1,15})(?:[.,](\d{1,3}))?$/;

/** The invoices that say or are still owed exactly what someone has typed, in whatever currency. */
const coming = (search: string): SQL | undefined => {
  const [text, whole = "", fraction = "0"] = amount.exec(String.trim(search)) ?? [];
  const units = sql`${`${whole}.${fraction}`}::numeric * 10::numeric ^ ${currencies.decimals}`;
  return text === undefined ? undefined : sql`${units} in (${invoices.total}, ${invoices.payable}, ${open})`;
};

const isFigure = Schema.is(InvoiceFigure);

/** The condition that a filter makes, but for the status and the currency. */
const meant = Effect.fnUntraced(function* (filter: InvoiceFiguresFilter) {
  const { read } = yield* Database;
  const { customerId, dueBefore, gateway, hold, issuedFrom, issuedUntil, search } = filter;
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
    dueBefore === undefined ? undefined : lt(invoices.dueOn, dueBefore),
    gateway === undefined ? undefined : or(eq(invoices.gateway, gateway), paidWith(gateway)),
    hold === undefined ? undefined : sql`${invoices.hold} ->> '_tag' = ${hold}`,
    search === undefined || search === "" ? undefined : found(search),
  );
});

/** The invoices that match, in the order that staff ask for. */
export const list = Effect.fn("InvoiceList.list")(function* (filter: StaffInvoiceFilter) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { currency, status } = filter;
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
    .where(
      and(
        order.where,
        yield* meant(filter),
        currency === undefined ? undefined : eq(customers.currency, currency),
        status === undefined
          ? undefined
          : isFigure(status)
            ? figures(today)[status].where
            : eq(invoices.status, status),
      ),
    )
    .orderBy(...order.orderBy)
    .limit(size + 1);
  const { entries, next } = order.partOf(found);
  return {
    entries: Array.map(entries, ({ customerId, group, money, name, ...invoice }) =>
      entryOf({ ...invoice, customer: { id: customerId, name, group, money } }),
    ),
    next,
  };
});

/** What the invoices that match come to, for each currency by itself. What counts none is left out. */
export const tallies = Effect.fn("InvoiceList.tallies")(function* (filter: InvoiceFiguresFilter) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const counted = figures(today);
  const tally = (figure: InvoiceFigure) => {
    const { amount: added, where } = counted[figure];
    return {
      count: sql`count(*) filter (where ${where})`.mapWith(Number),
      sum: sql`coalesce(sum(${added}) filter (where ${where}), 0)`.mapWith(invoices.payable),
    };
  };
  const found = yield* read
    .select({
      currency: { code: currencies.code, decimals: currencies.decimals },
      overdue: tally("overdue"),
      upcoming: tally("upcoming"),
      paid_this_month: tally("paid_this_month"),
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(yield* meant(filter))
    .groupBy(currencies.code)
    .orderBy(currencies.code);
  return Array.flatMap(InvoiceFigure.literals, (figure) =>
    Array.flatMap(found, ({ currency, ...of }) => {
      const { count, sum } = of[figure];
      return count === 0 ? [] : [{ figure, count, sum: { amount: sum, currency } } satisfies InvoiceTally];
    }),
  );
});
