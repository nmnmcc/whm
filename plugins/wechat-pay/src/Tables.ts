/**
 * What the plugin remembers: the trades of checkouts, which both modules keep
 * apart, and the platform certificates that merchants fetched.
 */
import { type Domain, type Gateway, type Money, Tables } from "@nmnmcc/wsctl/plugin";
import { sql } from "drizzle-orm";
import { bigint, boolean, index, primaryKey, text, uuid } from "drizzle-orm/pg-core";

/** Exported, as drizzle-kit creates only the schemas that it finds exported. */
export const schema = Tables.schema("wechat-pay");

/** One for each checkout, under a number of its own at WeChat Pay, kept before WeChat Pay hears of it. */
export const trades = schema.table(
  "trades",
  {
    number: text("number").primaryKey(),
    /** Each module finds its own trades alone. */
    module: text("module").notNull(),
    payableId: uuid("payable_id").$type<Gateway.PayableId>().notNull(),
    /** In the smallest unit of the currency, as WeChat Pay counts. */
    amount: bigint("amount", { mode: "number" }).$type<Money.Amount.Amount>().notNull(),
    currency: text("currency").$type<Domain.CurrencyCode>().notNull(),
    /** Where WeChat Pay tells of it, and of its refunds. */
    notifyUrl: text("notify_url").notNull(),
    /** Whether it may still be paid, so that a new checkout closes it and coming back asks about it. */
    open: boolean("open").notNull().default(true),
    createdAt: Tables.instant("created_at")
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.payableId)],
);

/** The platform certificates of WeChat Pay, which a merchant trusts as they open with its APIv3 key. */
export const certificates = schema.table(
  "certificates",
  {
    /** The merchant who signs: the merchant itself, or the institution of a sub-merchant. */
    merchantId: text("merchant_id").notNull(),
    /** In capitals, without zeros in front. */
    serial: text("serial").notNull(),
    /** In PEM. */
    certificate: text("certificate").notNull(),
  },
  (t) => [primaryKey({ columns: [t.merchantId, t.serial] })],
);

/** When the platform certificates of a merchant were fetched last, as anyone can name one that is not known. */
export const fetches = schema.table("fetches", {
  merchantId: text("merchant_id").primaryKey(),
  fetchedAt: Tables.instant("fetched_at").notNull(),
});
