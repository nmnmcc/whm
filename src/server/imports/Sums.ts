/**
 * What has to be the same there and here: what was invoiced and paid, what is still to be paid, and what customers have
 * in advance. What cannot be taken over is counted there all the same, so it shows as a difference.
 */
import { and, eq, ne, type SQL, sql } from "drizzle-orm";
import { Array, Effect, Option, Order, Result, String, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { ImportSum } from "#domain/Imports";
import type { Currency } from "#domain/Money";

import { Writer } from "../database/Database.ts";
import * as tables from "../database/schema/index.ts";
import { type Ground, oneOf } from "./Ground.ts";
import { invoicesOf } from "./Money.ts";
import { readIn, type Tables } from "./Reading.ts";
import type { Judged } from "./Writing.ts";

/** A part of one of the sums. */
interface Part {
  readonly of: ImportSum["of"];
  readonly currency: Currency;
  readonly amount: Amount.Amount;
}

/** The same amount with the other sign, as it is written. */
const less = (text = "0"): string => (String.startsWith("-")(text) ? String.slice(1)(text) : `-${text}`);

/** What the files say. A line that cannot be read is in no sum, and neither is anything of which nobody knows the currency. */
const there = ({ catalog }: Ground, files: Tables, { customers }: Judged): ReadonlyArray<Part> => {
  const named = new Map(Array.map(files.customers, ({ cells }) => [cells["id"] ?? "", cells["currency"]] as const));
  const currencyOf = (customer: string): Option.Option<Currency> =>
    Result.match(customers.find(customer), {
      onSuccess: ({ currency: code, decimals }) => Option.some({ code, decimals }),
      onFailure: () => {
        if (!named.has(customer)) return Option.none();
        const code = named.get(customer);
        return code === undefined ? catalog.ownCurrency : Result.getSuccess(catalog.currency(code));
      },
    });
  const parts = (customer: string, amounts: Partial<Record<ImportSum["of"], ReadonlyArray<string | undefined>>>) =>
    Option.match(currencyOf(customer), {
      onNone: () => [],
      onSome: ({ code, decimals }): ReadonlyArray<Part> =>
        Array.flatMap(ImportSum.fields.of.literals, (of) =>
          Array.flatMap(amounts[of] ?? [], (text = "0") =>
            Array.map(Option.toArray(Amount.parse(text, decimals)), (amount) => ({
              of,
              currency: { code, decimals },
              amount,
            })),
          ),
        ),
    });
  const invoices = readIn(files.invoices);
  const unpaid = new Set(
    Array.filterMap(invoices, ({ id, status }) => (status === "unpaid" ? Result.succeed(id) : Result.failVoid)),
  );
  const invoiceOf = invoicesOf(files);
  return [
    ...Array.flatMap(readIn(files.customers), ({ credit, id }) => parts(id, { credit: [credit] })),
    ...Array.flatMap(invoices, ({ credit, customer, status, total }) =>
      parts(customer, {
        invoiced: status === "cancelled" ? [] : [total],
        open: status === "unpaid" ? [total, less(credit)] : [],
      }),
    ),
    ...Array.flatMap(readIn(files.payments), (payment) => {
      const isForUnpaid = unpaid.has(invoiceOf(payment) ?? "");
      return parts(payment.customer, { paid: [payment.amount], open: isForUnpaid ? [less(payment.amount)] : [] });
    }),
  ];
};

/** What the records here say that are not refused, once they are written. */
const here = Effect.fnUntraced(function* ({ customers: owners, money }: Judged) {
  const writer = yield* Writer;
  const { currencies, customers, invoices, transactions } = tables;
  const currency = { code: currencies.code, decimals: currencies.decimals };
  const total = (amount: SQL) => sql`coalesce(sum(${amount}), 0)`.mapWith(invoices.total);
  const billed = yield* writer
    .select({
      currency,
      invoiced: total(sql`${invoices.total}`),
      open: total(
        sql`case when ${invoices.status} = 'unpaid' then ${invoices.payable} - ${invoices.paid} - ${invoices.credit} end`,
      ),
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(and(oneOf(invoices.id, money.invoices.records, "uuid"), ne(invoices.status, "cancelled")))
    .groupBy(currencies.code);
  const paid = yield* writer
    .select({ currency, paid: total(sql`${transactions.amount}`) })
    .from(transactions)
    .innerJoin(customers, eq(customers.id, transactions.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(oneOf(transactions.id, money.payments.records, "uuid"))
    .groupBy(currencies.code);
  const held = yield* writer
    .select({ currency, credit: total(sql`${customers.credit}`) })
    .from(customers)
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(oneOf(customers.id, owners.records, "uuid"))
    .groupBy(currencies.code);
  return [
    ...Array.flatMap(billed, ({ currency: each, invoiced, open }): ReadonlyArray<Part> => [
      { of: "invoiced", currency: each, amount: invoiced },
      { of: "open", currency: each, amount: open },
    ]),
    ...Array.map(paid, ({ currency: each, paid: amount }): Part => ({ of: "paid", currency: each, amount })),
    ...Array.map(held, ({ credit: amount, currency: each }): Part => ({ of: "credit", currency: each, amount })),
  ];
});

const sumOf = (parts: ReadonlyArray<Part>, of: ImportSum["of"], currency: Currency) => ({
  currency,
  amount: Amount.sumAll(
    Array.map(
      Array.filter(parts, (part) => part.of === of && part.currency.code === currency.code),
      Struct.get("amount"),
    ),
  ),
});

/** Each sum in each currency, as the files have it and as it is here now. */
export const sumsOf = Effect.fn("Sums.sumsOf")(function* (ground: Ground, files: Tables, judged: Judged) {
  const asked = there(ground, files, judged);
  const found = yield* here(judged);
  const currencies = Array.dedupe(Array.map([...asked, ...found], ({ currency }) => currency));
  const inOrder = Array.sort(
    currencies,
    Order.mapInput(Order.String, ({ code }: Currency) => code),
  );
  return Array.flatMap(inOrder, (currency) =>
    Array.map(ImportSum.fields.of.literals, (of): ImportSum => ({
      of,
      there: sumOf(asked, of, currency),
      here: sumOf(found, of, currency),
    })),
  );
});
