/**
 * What a plugin keeps for itself, such as the certificates that a provider
 * sends now and then, or which trades belong to an invoice. It is the
 * `KeyValueStore` of Effect, whose keys only the plugin sees. wsctl keeps
 * them in its database, with its backups, and they are written at once.
 *
 * **Example** (Typed records)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert"
 * import { Effect, Option, Schema } from "effect"
 * import { KeyValueStore } from "effect/persistence"
 * import { Records } from "@nmnmcc/wsctl/plugin"
 *
 * const trades = Records.typed(Schema.Array(Schema.String))
 *
 * const found = Effect.gen(function* () {
 *   const store = yield* trades
 *   yield* store.set("invoice/42", ["T1", "T2"])
 *   return yield* store.get("invoice/42")
 * }).pipe(Effect.provide(KeyValueStore.layerMemory), Effect.runSync)
 *
 * deepStrictEqual(found, Option.some(["T1", "T2"]))
 * ```
 *
 * @since 0.1.0
 */
import { Effect, type Schema } from "effect";
import { KeyValueStore } from "effect/persistence";

/**
 * The records of the plugin with values of a schema, which are stored as its
 * JSON.
 *
 * @since 0.1.0
 */
export const typed = <S extends Schema.Constraint>(schema: S) =>
  Effect.map(KeyValueStore.KeyValueStore, (store) => KeyValueStore.toSchemaStore(store, schema));
