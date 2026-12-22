/** The table of the jobs. The queue of Effect works with it, and has migrations of its own for it. */
import { Array, Effect, Layer, Struct } from "effect";
import { PersistedQueue } from "effect/persistence";
import { SqlClient } from "effect/sql";

const inTable = { tableName: "jobs" };

/** Keeps jobs in the database, so that none is lost. */
export const layer = PersistedQueue.layer.pipe(Layer.provideMerge(PersistedQueue.layerStorageSql(inTable)));

/** Makes the table, or brings it up to date. */
export const migrations = Effect.scoped(Layer.build(PersistedQueue.layerMigrationsSql(inTable)));

/** The names of its migrations: those that this version knows, and those that the database has. */
export const progress = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const known = yield* Effect.orDie(PersistedQueue.migrationsSql(inTable));
  // The first migration makes this table.
  const history = yield* sql`select from pg_tables where schemaname = 'public' and tablename = 'jobs_migrations'`;
  const applied = Array.isReadonlyArrayEmpty(history)
    ? []
    : yield* sql<{ name: string }>`select name from jobs_migrations`;
  const named = Array.map((name: string) => `jobs/${name}`);
  return { known: named(Array.map(known, ([, name]) => name)), applied: named(Array.map(applied, Struct.get("name"))) };
});
