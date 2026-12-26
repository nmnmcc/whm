import { assert, describe, it } from "@effect/vitest";
import { getTableName } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { Array, Record } from "effect";

import type { Amount } from "#domain/Amount";
import { OwnAmountPlace } from "#domain/Currencies";
import * as tables from "#server/database/schema/index";
import type { KeptSettings } from "#server/Operation";
import { places } from "#server/OwnAmounts";

/** Whether a value has a plain amount in it. */
type HasPlain<A> = A extends Amount
  ? true
  : A extends string | number | boolean | null | undefined
    ? false
    : A extends ReadonlyArray<infer Item>
      ? HasPlain<Item>
      : { [Key in keyof A]-?: HasPlain<A[Key]> }[keyof A];

/** The rules have no currency beside their amounts, so none of them may be a plain one. */
const areOwn: true extends HasPlain<KeptSettings> ? false : true = true;

type Tables = typeof tables;
type IsPlain<Value> = [Extract<Value, Amount>] extends [never] ? never : true;
/** The tables that have a column of plain amounts. */
type WithPlain = {
  [Name in keyof Tables]: Tables[Name] extends { readonly $inferSelect: infer Row }
    ? [{ [Key in keyof Row]-?: IsPlain<Row[Key]> }[keyof Row]] extends [never]
      ? never
      : Name
    : never;
}[keyof Tables];
const withPlain: Readonly<Record<WithPlain, PgTable>> = {
  allocations: tables.allocations,
  bankEntries: tables.bankEntries,
  commissions: tables.commissions,
  conversions: tables.conversions,
  corrections: tables.corrections,
  creditEntries: tables.creditEntries,
  creditedItems: tables.creditedItems,
  customers: tables.customers,
  disputes: tables.disputes,
  domains: tables.domains,
  invoiceItems: tables.invoiceItems,
  invoices: tables.invoices,
  meters: tables.meters,
  monthlyFigures: tables.monthlyFigures,
  orders: tables.orders,
  payoutRequests: tables.payoutRequests,
  payouts: tables.payouts,
  prices: tables.prices,
  quoteItems: tables.quoteItems,
  services: tables.services,
  settlements: tables.settlements,
  tldFees: tables.tldFees,
  tldPrices: tables.tldPrices,
  transactions: tables.transactions,
};

/** Whether the rows of a table say in which currency they are, themselves or by a record to which they belong. */
const leadsToCurrency = (table: PgTable, passed: ReadonlyArray<PgTable> = []): boolean =>
  table === tables.currencies ||
  (!Array.some(passed, (each) => each === table) &&
    Array.some(getTableConfig(table).foreignKeys, (key) =>
      leadsToCurrency(key.reference().foreignTable, [...passed, table]),
    ));

describe("Amounts in the default currency", () => {
  it("are found in every table that has any, by the type of its columns", () => {
    assert.isTrue(areOwn);
    assert.sameMembers(
      Array.flatMap(places, ({ columns, table }) => Array.map(columns, ({ key }) => `${getTableName(table)}.${key}`)),
      [
        "affiliates.commission",
        "hooks.conditions",
        "products.commission",
        "servers.monthlyCost",
        "tlds.cost",
        "tlds.rule",
        "ways.maximum",
        "ways.minimum",
      ],
    );
  });

  it("are counted for whoever changes the default currency, wherever they are", () => {
    const named = Array.map(places, ({ table }) => getTableName(table));
    assert.sameMembers(named, [...OwnAmountPlace.literals]);
  });

  it("are the only ones whose table does not say which currency they are in", () => {
    const lost = Array.filter(Record.values(withPlain), (table) => !leadsToCurrency(table));
    assert.deepStrictEqual(Array.map(lost, getTableName), []);
  });
});
