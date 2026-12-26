/** The operator's own accounts at banks, and the money that came there. */
import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, snakeCase, text, unique, uuid } from "drizzle-orm/pg-core";

import type { Amount } from "#domain/Amount";
import { StatementLayout } from "#domain/BankEntries";
import type { BankAccountId, BankEntryId, CustomerId, SettlementId, TransactionId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import type { CurrencyCode } from "#domain/Text";

import { bytes, day, id, instant, json } from "../columns.ts";
import { searchable } from "../Search.ts";
import { currencies } from "./catalog.ts";
import { customers } from "./customers.ts";
import { transactions } from "./sales.ts";

export const bankAccounts = snakeCase.table(
  "bank_accounts",
  {
    id: id<BankAccountId>(),
    /** Its number at the bank, such as an IBAN. One number can have accounts in several currencies. */
    number: text().notNull(),
    /** What the bank calls it. Is empty if it does not say so. */
    name: text().notNull(),
    currency: text()
      .$type<CurrencyCode>()
      .notNull()
      .references(() => currencies.code),
    /** The way to pay as which its money is entered into the books. */
    gateway: text().notNull(),
    /** Whether money is matched by itself if everything agrees. */
    isAutomatic: boolean().notNull(),
    /** When a statement was read last. */
    readAt: instant().notNull(),
  },
  (t) => [unique().on(t.number, t.currency)],
);

/** How tables are read, by the names of their columns, so that a bank has to be explained only once. */
export const bankLayouts = snakeCase.table("bank_layouts", {
  fingerprint: bytes().primaryKey(),
  layout: json(StatementLayout).notNull(),
});

/** What each payment provider has sent to the bank, as it tells of it. */
export const settlements = snakeCase.table(
  "settlements",
  {
    id: id<SettlementId>(),
    gateway: text().$type<GatewayName>().notNull(),
    /** The provider's name for it. */
    reference: text().notNull(),
    /** The day on which the provider expects it at the bank. */
    day: day().notNull(),
    amount: bigint({ mode: "number" }).$type<Amount>().notNull(),
    currency: text()
      .$type<CurrencyCode>()
      .notNull()
      .references(() => currencies.code),
    /** What the bank writes beside it. */
    statement: text().notNull(),
  },
  (t) => [unique().on(t.gateway, t.reference), index().on(t.currency, t.amount)],
);

/** With which of them the money of a payment went to the bank. */
export const settledPayments = snakeCase.table(
  "settled_payments",
  {
    transactionId: uuid()
      .$type<TransactionId>()
      .primaryKey()
      .references(() => transactions.id),
    settlementId: uuid()
      .$type<SettlementId>()
      .notNull()
      .references(() => settlements.id, { onDelete: "cascade" }),
  },
  (t) => [index().on(t.settlementId)],
);

/** Each payment that came once, however often the bank tells of it. */
export const bankEntries = snakeCase.table(
  "bank_entries",
  {
    id: id<BankEntryId>(),
    accountId: uuid()
      .$type<BankAccountId>()
      .notNull()
      .references(() => bankAccounts.id),
    /** Tells it from all others of the account. */
    fingerprint: bytes().notNull(),
    /** What the bank calls it. Is empty if it has no name there. */
    reference: text().notNull(),
    bookedOn: day().notNull(),
    /** In the currency of the account. */
    amount: bigint({ mode: "number" }).$type<Amount>().notNull(),
    /** Who paid, from which account of theirs, and what they wrote. It goes with the customer when they are erased. */
    party: text().notNull(),
    partyAccount: text().notNull(),
    text: text().notNull(),
    /** The payment that it is in the books. */
    transactionId: uuid()
      .$type<TransactionId>()
      .unique()
      .references(() => transactions.id),
    /** What a payment provider sent with it. Its payments are in the books already. */
    settlementId: uuid()
      .$type<SettlementId>()
      .unique()
      .references(() => settlements.id),
    /** Whether it is from no customer. */
    isIgnored: boolean().notNull().default(false),
  },
  (t) => [
    unique().on(t.accountId, t.fingerprint),
    index("bank_entries_searchable").using("gin", sql`${searchable.bankEntry(t)} gin_trgm_ops`),
    check(
      "bank_entries_meaning",
      sql`num_nonnulls(${t.transactionId}, ${t.settlementId}, nullif(${t.isIgnored}, false)) <= 1`,
    ),
    check("bank_entries_came", sql`${t.amount} > 0`),
  ],
);

/** Who has paid for which customer before, by the number of their account, or by their name where the bank tells only that. */
export const bankPayers = snakeCase.table(
  "bank_payers",
  {
    party: text().primaryKey(),
    customerId: uuid()
      .$type<CustomerId>()
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
  },
  (t) => [index().on(t.customerId)],
);
