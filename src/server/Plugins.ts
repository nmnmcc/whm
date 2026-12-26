/**
 * The plugins of the installation as staff see them: what each brings, and
 * what those that are gone left behind. Switching a plugin off ends what it is
 * asked for, and keeps its settings and tables.
 */
import { and, eq, inArray, max, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Record, Schema, String } from "effect";
import { SqlClient } from "effect/sql";

import { NotFound } from "#domain/Errors";
import { ModuleName } from "#domain/Modules";
import { type PluginsView, Remains, schemaOf } from "#domain/Plugins";

import * as ConnectionSecrets from "./ConnectionSecrets.ts";
import { beyond } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import { audit, inquiry, Office, operation } from "./Operation.ts";
import { Listeners, Plugins } from "./plugins/Loader.ts";
import { Registry } from "./plugins/Registry.ts";
import { recordOf, recordsSchema } from "./plugins/Tables.ts";

const StoredKey = Schema.TemplateLiteralParser([Remains.fields.kind, ":", ModuleName]);

/** What stored settings name: a plugin, or a module of one. Those of the company name neither. */
const namedBy = (key: string): Option.Option<Remains> =>
  Option.map(Schema.decodeUnknownOption(StoredKey)(key), ([kind, , name]) => ({ kind, name }));

const Recorded = Schema.Array(Schema.Struct({ name: Schema.String }));

/** The plugins whose tables were made, by the records of their migrations. */
const migrated = Effect.gen(function* () {
  const client = yield* SqlClient.SqlClient;
  const rows = yield* client`
    SELECT substr(table_name, 8) AS name FROM information_schema.tables
    WHERE table_schema = ${recordsSchema} AND table_name LIKE 'plugin\_%'
  `.pipe(Effect.flatMap(Schema.decodeUnknownEffect(Recorded)), Effect.orDie);
  return Array.getSomes(
    Array.map(rows, ({ name }) => Schema.decodeOption(ModuleName)(String.replaceAll(name, "_", "-"))),
  );
});

export const list = Effect.gen(function* () {
  // With time, what failed is too long ago to count.
  yield* beyond;
  const { read } = yield* Database;
  const { now } = yield* Office;
  const found = yield* Plugins;
  const registry = yield* Registry;
  const listeners = yield* Listeners;
  const names = Array.flatMap(found, ({ modules }) => Array.map(modules, ({ name }) => name));
  const failures = yield* Effect.orDie(
    read
      .select({
        module: tables.moduleLogs.module,
        at: max(tables.moduleLogs.createdAt),
        lately:
          sql`count(*) filter (where ${tables.moduleLogs.createdAt} > ${DateTime.formatIso(DateTime.subtract(now, { days: 30 }))})`.mapWith(
            globalThis.Number,
          ),
      })
      .from(tables.moduleLogs)
      .where(and(eq(tables.moduleLogs.failed, true), inArray(tables.moduleLogs.module, names)))
      .groupBy(tables.moduleLogs.module),
  );
  const failed = Record.fromEntries(Array.map(failures, ({ at, lately, module }) => [module, { at, lately }] as const));
  const plugins = yield* Effect.forEach(found, (plugin) =>
    Effect.map(Modules.isOn(plugin.name), (enabled) => ({
      ...plugin,
      enabled,
      hears: listeners.get(plugin.name)?.hears ?? [],
      modules: Array.map(plugin.modules, (module) => ({
        ...module,
        failedAt: failed[module.name]?.at ?? null,
        failures: failed[module.name]?.lately ?? 0,
      })),
    })),
  );
  const stored = yield* Effect.orDie(read.select({ key: tables.settings.key }).from(tables.settings));
  const recorded = yield* migrated;
  const loaded = new Set(Array.map(found, ({ name }) => name));
  const isThere = ({ kind, name }: Remains) => (kind === "plugin" ? loaded : registry[kind]).has(name);
  const left: ReadonlyArray<Remains> = [
    ...Array.getSomes(Array.map(stored, ({ key }) => namedBy(key))),
    ...Array.map(recorded, (plugin): Remains => ({ kind: "plugin", name: plugin })),
  ];
  const remains = Array.dedupeWith(
    Array.filter(left, (remain) => !isThere(remain)),
    (a: Remains, b: Remains) => a.kind === b.kind && a.name === b.name,
  );
  return { plugins, remains } satisfies PluginsView;
}).pipe(Effect.withSpan("Plugins.list"));

/** Switches a plugin that is loaded on or off. */
export const switchTo = Effect.fn("Plugins.switchTo")(function* (name: ModuleName, enabled: boolean) {
  yield* Effect.fromOption(
    Array.findFirst(yield* Plugins, (plugin) => plugin.name === name),
    () => new NotFound(),
  );
  yield* Modules.switchPlugin(name, enabled);
});

/**
 * Forgets what a plugin that is gone left: the settings of one of its
 * modules, or its own state and its tables with the record of their
 * migrations. What was paid through it stays in the books.
 */
export const forget = Effect.fn("Plugins.forget")(function* (remains: Remains) {
  const { remains: all } = yield* inquiry(list);
  const left = Array.findFirst(all, ({ kind, name }) => kind === remains.kind && name === remains.name);
  yield* Effect.fromOption(left, () => new NotFound());
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* writer.delete(tables.settings).where(eq(tables.settings.key, `${remains.kind}:${remains.name}`));
      if (remains.kind === "plugin") {
        const client = yield* SqlClient.SqlClient;
        const { migrationsSchema, migrationsTable } = recordOf(remains.name);
        yield* client`DROP SCHEMA IF EXISTS ${client(schemaOf(remains.name))} CASCADE`;
        yield* client`DROP TABLE IF EXISTS ${client(migrationsSchema)}.${client(migrationsTable)}`;
      } else {
        yield* ConnectionSecrets.forget({ _tag: "Module", kind: remains.kind, name: remains.name });
      }
      yield* audit({ _tag: "RecordDeleted", record: remains.kind, name: remains.name });
    }),
  );
});
