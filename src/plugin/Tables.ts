/**
 * The tables of a plugin, which it has as wsctl has its own: in a schema of
 * its own, made and changed by its migrations, and read and written through
 * `Database`. `read` reads, and only `transaction` writes, so that every
 * change is part of a transaction, and an answer that wsctl keeps ends when
 * a table that it was made from changes.
 *
 * The tables are made with Drizzle, as those of wsctl, and `drizzle-kit
 * generate` writes their migrations into the folder that `Plugin.make` names.
 * `wsctl migrate` runs them after those of wsctl.
 *
 * @since 0.1.0
 */
import { pgSchema } from "drizzle-orm/pg-core";

import { schemaOf } from "#domain/Plugins";

/**
 * The database of wsctl, with which a module reads and writes its tables.
 *
 * @since 0.1.0
 */
export { Database, Writer } from "#server/database/Database";

/**
 * The accounts of customers, for the columns that refer to them. Rows that do
 * go when the account is erased, and move when it is joined with another.
 *
 * @since 0.1.0
 */
export { customers } from "#server/database/schema/customers";

/**
 * The column types of wsctl, which hold types of the domain: `instant` a
 * `DateTime.Utc`, `day` a `CalendarDate`, `address` a `URL`, `json` a value of
 * a schema, `bytes` bytes, `network` a network of the internet, and `id` the
 * identity that the database gives a record.
 *
 * @since 0.1.0
 */
export { address, bytes, day, id, instant, json, network } from "#server/database/columns";

/**
 * The schema of the tables of a plugin, which is named after it.
 *
 * **Example** (A table of a plugin)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert"
 * import { Tables } from "@nmnmcc/wsctl/plugin"
 * import { getTableConfig, text } from "drizzle-orm/pg-core"
 *
 * const trades = Tables.schema("alipay-global").table("trades", { trade: text().primaryKey() })
 *
 * deepStrictEqual(getTableConfig(trades).schema, "alipay_global")
 * ```
 *
 * @since 0.1.0
 */
export const schema = (plugin: string) => pgSchema(schemaOf(plugin));
