/**
 * What plugins keep for themselves, in the table `plugin_records`, each under
 * its own name. A plugin sees its keys alone.
 */
import { and, count, eq, sql } from "drizzle-orm";
import { Array, Effect, Option, Struct } from "effect";
import { Base64 } from "effect/encoding";
import { KeyValueStore } from "effect/persistence";

import type { ModuleName } from "#domain/Modules";

import { Database, Writer } from "../database/Database.ts";
import { pluginRecords } from "../database/schema/index.ts";

/** The records of one plugin. Bytes are kept in Base64, as text is what a plugin writes for the most part. */
export const recordsOf = (plugin: ModuleName) =>
  Effect.map(Database, ({ read, transaction }) => {
    const ofPlugin = eq(pluginRecords.plugin, plugin);
    const at = (key: string) => and(ofPlugin, eq(pluginRecords.key, key));
    const get = (key: string) =>
      Effect.map(read.select({ value: pluginRecords.value }).from(pluginRecords).where(at(key)), (rows) =>
        Option.getOrUndefined(Option.map(Array.head(rows), Struct.get("value"))),
      ).pipe(Effect.orDie);
    const written = <A, E>(change: Effect.Effect<A, E, Writer>) => Effect.orDie(transaction(change));
    return KeyValueStore.make({
      get,
      getUint8Array: (key) =>
        Effect.map(get(key), (value) => (value === undefined ? undefined : new TextEncoder().encode(value))),
      set: (key, value) => {
        const text = typeof value === "string" ? value : Base64.encode(value);
        return written(
          Writer.use((writer) =>
            writer
              .insert(pluginRecords)
              .values({ plugin, key, value: text })
              .onConflictDoUpdate({
                target: [pluginRecords.plugin, pluginRecords.key],
                set: { value: text, updatedAt: sql`now()` },
              }),
          ),
        );
      },
      remove: (key) => written(Writer.use((writer) => writer.delete(pluginRecords).where(at(key)))),
      clear: written(Writer.use((writer) => writer.delete(pluginRecords).where(ofPlugin))),
      size: Effect.map(read.select({ count: count() }).from(pluginRecords).where(ofPlugin), (rows) =>
        Array.match(rows, { onEmpty: () => 0, onNonEmpty: ([first]) => first.count }),
      ).pipe(Effect.orDie),
      keys: Effect.map(
        read.select({ key: pluginRecords.key }).from(pluginRecords).where(ofPlugin),
        Array.map(Struct.get("key")),
      ).pipe(Effect.orDie),
    });
  });
