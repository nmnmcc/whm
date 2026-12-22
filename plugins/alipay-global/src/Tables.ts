/** The tables of the plugin, in the schema named after it. */
import { type Domain, type Gateway, Tables } from "@nmnmcc/wsctl/plugin";
import { bigint, boolean, index, primaryKey, text, uuid } from "drizzle-orm/pg-core";

/** Exported, as drizzle-kit creates only the schemas that it finds exported. */
export const schema = Tables.schema("alipay-global");

/**
 * The payment requests of checkouts and of charges of kept accounts: the
 * payable that each pays, how much in the smallest unit of its currency, and
 * until when. A request is kept after it ends, so that a payment of it is
 * still booked.
 */
export const trades = schema.table(
  "trades",
  {
    id: text().primaryKey(),
    payable: uuid().$type<Gateway.PayableId>().notNull(),
    units: bigint({ mode: "number" }).notNull(),
    currency: text().$type<Domain.CurrencyCode>().notNull(),
    expires: Tables.instant().notNull(),
    charge: boolean().notNull(),
  },
  (t) => [index().on(t.payable)],
);

/**
 * The request that a charge of a kept account sends for a payable and an
 * amount. A repeated charge sends it again, so that Antom charges once, until
 * it fails.
 */
export const charges = schema.table(
  "charges",
  {
    payable: uuid().$type<Gateway.PayableId>().notNull(),
    units: bigint({ mode: "number" }).notNull(),
    trade: text()
      .notNull()
      .unique()
      .references(() => trades.id),
  },
  (t) => [primaryKey({ columns: [t.payable, t.units] })],
);

/** The payment of each refund, by the ID of its request, as the notification of a refund names it only at times. */
export const refunds = schema.table("refunds", {
  request: text().primaryKey(),
  payment: text().notNull(),
});
