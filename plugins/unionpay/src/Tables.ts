/** What the plugin remembers: the trades of checkouts, and the refunds that were asked for. */
import { type Gateway, Tables } from "@nmnmcc/wsctl/plugin";
import { sql } from "drizzle-orm";
import { index, text, uuid } from "drizzle-orm/pg-core";

/** Exported, as drizzle-kit creates only the schemas that it finds exported. */
export const schema = Tables.schema("unionpay");

/**
 * One for each checkout of a payable, kept before UnionPay hears of it. Its
 * fields are as UnionPay was sent them, and its product and address for
 * notifications go into a refund of it again.
 */
export const trades = schema.table(
  "trades",
  {
    orderId: text("order_id").primaryKey(),
    payableId: uuid("payable_id").$type<Gateway.PayableId>().notNull(),
    /** In the time of Beijing, as `YYYYMMDDhhmmss`: UnionPay knows a trade by it and its order. */
    txnTime: text("txn_time").notNull(),
    /** In fen, as UnionPay writes them, so that what it tells of is compared with what it was asked. */
    txnAmt: text("txn_amt").notNull(),
    bizType: text("biz_type").notNull(),
    channelType: text("channel_type").notNull(),
    backUrl: text("back_url").notNull(),
    /** UnionPay's name of the payment, once it tells of one, by which refunds name it. */
    queryId: text("query_id").unique(),
    createdAt: Tables.instant("created_at")
      .notNull()
      .default(sql`now()`),
  },
  (t) => [index().on(t.payableId)],
);

/** A refund that was asked for under a key, so that asking again with that key is the same refund. */
export const refunds = schema.table("refunds", {
  key: text("key").primaryKey(),
  orderId: text("order_id").notNull(),
  txnTime: text("txn_time").notNull(),
});
