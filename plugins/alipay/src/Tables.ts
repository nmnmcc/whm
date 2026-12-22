/** The tables of the plugin, in the schema named after it. */
import { type Gateway, Tables } from "@nmnmcc/wsctl/plugin";
import { index, text, uuid } from "drizzle-orm/pg-core";

/** Exported, as drizzle-kit creates only the schemas that it finds exported. */
export const schema = Tables.schema("alipay");

/**
 * The trade of each checkout: the payable that it pays, how much in yuan, and
 * until when it can be paid. A trade is kept after it ends, so that a payment
 * of it is still booked.
 */
export const trades = schema.table(
  "trades",
  {
    number: text().primaryKey(),
    payable: uuid().$type<Gateway.PayableId>().notNull(),
    amount: text().notNull(),
    expires: Tables.instant().notNull(),
  },
  (t) => [index().on(t.payable)],
);
