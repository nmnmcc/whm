/**
 * The plugins of the installation as staff see them: what each brings, and
 * what those that are gone left behind. Switching a plugin off ends what it is
 * asked for, and keeps its settings and tables.
 */
import { and, eq, inArray, like, max, or } from "drizzle-orm";
import { Array, Effect, Option, Record, Result, Schema, String } from "effect";
import { SqlClient } from "effect/sql";

import { NotFound } from "#domain/Errors";
import { ModuleName } from "#domain/Modules";
import { type PluginsView, type Remains, schemaOf } from "#domain/Plugins";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import { Authorities } from "./modules/Authority.ts";
import { Gateways } from "./modules/Gateway.ts";
import { audit, operation } from "./Operation.ts";
import { Listeners, Plugins } from "./plugins/Loader.ts";
import { recordOf, recordsSchema } from "./plugins/Tables.ts";

/** What stored settings name: a plugin, or a module of one. */
const kindOf = (key: string): Option.Option<Remains> => {
  const [kind, name = ""] = String.split(key, ":");
  return kind === "plugin" || kind === "gateway" || kind === "authority" ? Option.some({ kind, name }) : Option.none();
};

const Recorded = Schema.Array(Schema.Struct({ name: Schema.String }));

/** The plugins whose tables were made, by the records of their migrations. */
const migrated = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql`
    SELECT substr(table_name, 8) AS name FROM information_schema.tables
    WHERE table_schema = ${recordsSchema} AND table_name LIKE 'plugin\_%'
  `.pipe(Effect.flatMap(Schema.decodeUnknownEffect(Recorded)), Effect.orDie);
  return Array.getSomes(
    Array.map(rows, ({ name }) => Schema.decodeOption(ModuleName)(String.replaceAll(name, "_", "-"))),
  );
});

export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* Plugins;
  const gateways = yield* Gateways;
  const authorities = yield* Authorities;
  const listeners = yield* Listeners;
  const names = [...gateways.keys(), ...authorities.keys()];
  const failures = yield* Effect.orDie(
    read
      .select({ module: tables.moduleLogs.module, at: max(tables.moduleLogs.createdAt) })
      .from(tables.moduleLogs)
      .where(and(eq(tables.moduleLogs.failed, true), inArray(tables.moduleLogs.module, names)))
      .groupBy(tables.moduleLogs.module),
  );
  const failedAt = Record.fromEntries(Array.map(failures, ({ at, module }) => [module, at] as const));
  const plugins = yield* Effect.forEach(found, (plugin) =>
    Effect.map(Modules.isOn(plugin.name), (enabled) => ({
      ...plugin,
      enabled,
      hears: listeners.get(plugin.name)?.hears ?? [],
      modules: [
        ...Array.filterMap(plugin.gateways, (name) =>
          Result.fromNullishOr(gateways.get(name), () => undefined).pipe(
            Result.map(({ label }) => ({ name, kind: "gateway" as const, label, failedAt: failedAt[name] ?? null })),
          ),
        ),
        ...Array.filterMap(plugin.authorities, (name) =>
          Result.fromNullishOr(authorities.get(name), () => undefined).pipe(
            Result.map(({ label }) => ({ name, kind: "authority" as const, label, failedAt: failedAt[name] ?? null })),
          ),
        ),
      ],
    })),
  );
  const stored = yield* Effect.orDie(
    read
      .select({ key: tables.settings.key })
      .from(tables.settings)
      .where(
        or(
          like(tables.settings.key, "plugin:%"),
          like(tables.settings.key, "gateway:%"),
          like(tables.settings.key, "authority:%"),
        ),
      ),
  );
  const recorded = yield* migrated;
  const loaded = new Set(Array.map(found, ({ name }) => name));
  const isThere = ({ kind, name }: Remains) =>
    kind === "plugin" ? loaded.has(name) : (kind === "gateway" ? gateways : authorities).has(name);
  const left: ReadonlyArray<Remains> = [
    ...Array.getSomes(Array.map(stored, ({ key }) => kindOf(key))),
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
  const { remains: all } = yield* list;
  const left = Array.findFirst(all, ({ kind, name }) => kind === remains.kind && name === remains.name);
  yield* Effect.fromOption(left, () => new NotFound());
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* writer.delete(tables.settings).where(eq(tables.settings.key, `${remains.kind}:${remains.name}`));
      if (remains.kind === "plugin") {
        const sql = yield* SqlClient.SqlClient;
        const { migrationsSchema, migrationsTable } = recordOf(remains.name);
        yield* sql`DROP SCHEMA IF EXISTS ${sql(schemaOf(remains.name))} CASCADE`;
        yield* sql`DROP TABLE IF EXISTS ${sql(migrationsSchema)}.${sql(migrationsTable)}`;
      }
      yield* audit({ _tag: "RecordDeleted", record: remains.kind, name: remains.name });
    }),
  );
});
