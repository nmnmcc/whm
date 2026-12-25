/**
 * What a plugin keeps of customers, whose accounts can be erased and joined.
 * A column that refers to `Tables.customers` is all that most of it needs: the
 * rows go and move with everything else of the account. What is kept in another
 * way, and what an account can have only once, is in the hands of the plugin,
 * which says so with `holds` in `Plugin.make`.
 *
 * **Example** (Points, of which each account has one sum)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert"
 * import { Customers, Plugin, Tables } from "@nmnmcc/wsctl/plugin"
 * import { eq, sql } from "drizzle-orm"
 * import { getTableConfig, integer, uuid } from "drizzle-orm/pg-core"
 * import { Effect } from "effect"
 *
 * const points = Tables.schema("loyalty").table("points", {
 *   customer: uuid()
 *     .$type<Customers.CustomerId>()
 *     .primaryKey()
 *     .references(() => Tables.customers.id),
 *   sum: integer().notNull()
 * })
 *
 * const plugin = Plugin.make({
 *   name: "loyalty",
 *   texts: { en: { about: "Gives points for what customers pay." } },
 *   provides: {},
 *   migrations: "drizzle",
 *   holds: {
 *     // The points go with the account by themselves.
 *     erase: () => Effect.void,
 *     // Both accounts may have a sum, and only one can stay.
 *     merge: (merged, remaining) =>
 *       Effect.gen(function*() {
 *         const writer = yield* Tables.Writer
 *         const gone = yield* writer.delete(points).where(eq(points.customer, merged)).returning()
 *         yield* Effect.forEach(gone, ({ sum }) =>
 *           writer
 *             .insert(points)
 *             .values({ customer: remaining, sum })
 *             .onConflictDoUpdate({ target: points.customer, set: { sum: sql`${points.sum} + ${sum}` } }))
 *       })
 *   }
 * })
 *
 * deepStrictEqual(plugin.name, "loyalty")
 * deepStrictEqual(getTableConfig(points).foreignKeys.map((key) => key.reference().foreignTable), [Tables.customers])
 * ```
 *
 * @since 0.1.0
 */
import type { Effect } from "effect";

import type { Refused } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";
import type { Database, Failure, Writer } from "#server/database/Database";
import type { ModuleError } from "#server/modules/ModuleError";

export { CustomerId } from "#domain/Ids";

/**
 * What a plugin does with what it keeps when an account is erased, or joined
 * with another. It runs in the transaction of that, while everything is still
 * there, also if the plugin is switched off. If it fails, nothing has
 * happened, and staff read what it says with `Failure.refused`. What other
 * systems keep is not for now: hear of `CustomerErased`, which is told after it
 * is done.
 *
 * Two accounts that became one can be split again for some days, so `merge`
 * comes only after these. `CustomersMerged` is told as they begin, and
 * `CustomersSplit` if the two are split.
 *
 * @since 0.1.0
 */
export interface Holds {
  /** Forgets what is kept of a customer. */
  readonly erase: (customer: CustomerId) => Effect.Effect<unknown, ModuleError | Refused | Failure, Database | Writer>;
  /** Makes what is kept of one customer that of another, whose account takes in the first. */
  readonly merge: (
    merged: CustomerId,
    remaining: CustomerId,
  ) => Effect.Effect<unknown, ModuleError | Refused | Failure, Database | Writer>;
}
