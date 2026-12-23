/**
 * The tables of plugins. Each plugin has its own in a schema named after it,
 * which its migrations bring up to date after those of wsctl. Their changes
 * are noted as those of every table of wsctl are, so that an answer that was
 * made from them is not given again once they change.
 */
import type { MigrationConfig } from "drizzle-orm/migrator";
import { Array, Effect, Number, Path, Result, Schema, Struct } from "effect";
import { SqlClient } from "effect/sql";

import type { Migrations } from "#domain/Health";
import { schemaOf } from "#domain/Plugins";

import { type Candidate, type Checked, fitting, loadable } from "./Loader.ts";

/** The schema that the migrations of plugins are recorded in, beside those of wsctl, so that a plugin's holds its tables alone. */
export const recordsSchema = "drizzle";

/** The table that the migrations of a plugin are recorded in. */
export const recordOf = (plugin: string) => ({
  migrationsSchema: recordsSchema,
  migrationsTable: `plugin_${schemaOf(plugin)}`,
});

const Unnoted = Schema.Array(Schema.Struct({ name: Schema.String }));

/** Has every table of a schema note its changes. A name of PostgreSQL's own, quoted as needed, is all that is put into SQL. */
const noted = (schema: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const unnoted = yield* sql`
      SELECT c.oid::regclass::text AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ${schema} AND c.relkind IN ('r', 'p') AND NOT EXISTS (
        SELECT FROM pg_trigger t WHERE t.tgrelid = c.oid AND t.tgfoid = 'note_change'::regproc
      )
    `.pipe(Effect.flatMap(Schema.decodeUnknownEffect(Unnoted)));
    yield* Effect.forEach(
      unnoted,
      ({ name }) =>
        sql.unsafe(
          `CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ${name} FOR EACH STATEMENT EXECUTE FUNCTION note_change()`,
        ),
      { discard: true },
    );
  });

/** The plugins among some that have tables, and where the migrations of these are. */
const withTables = Effect.fnUntraced(function* (plugins: ReadonlyArray<Checked>) {
  const path = yield* Path.Path;
  return yield* Effect.forEach(
    Array.filterMap(plugins, ({ candidate: { directory }, plugin: { migrations: folder, name } }) =>
      folder === undefined ? Result.failVoid : Result.succeed({ name, directory, folder }),
    ),
    ({ directory, folder, name }) =>
      directory === null
        ? Effect.die(`The migrations of ${name} are nowhere to be found, as it lies in no directory.`)
        : Effect.succeed({
            name,
            config: { migrationsFolder: path.join(directory, folder), ...recordOf(name) } satisfies MigrationConfig,
          }),
  );
});

/**
 * Brings the tables of the plugins up to date, with `migrate` of the driver
 * that connects to PostgreSQL. Nothing is migrated if a plugin cannot be
 * loaded.
 */
export const migrations = Effect.fn("Plugins.migrations")(function* <E, R>(
  candidates: ReadonlyArray<Candidate>,
  migrate: (config: MigrationConfig) => Effect.Effect<unknown, E, R>,
) {
  yield* Effect.forEach(
    yield* withTables(yield* loadable(candidates)),
    ({ config, name }) => Effect.andThen(migrate(config), noted(schemaOf(name))),
    { discard: true },
  );
}, Effect.orDie);

/**
 * How many migrations of the plugins the database has, which it still lacks,
 * and which only another version of a plugin knows, each behind the name of
 * its plugin. `progressOf` of the driver tells it of one folder. A plugin that
 * cannot be loaded has none.
 */
export const progress = Effect.fn("Plugins.progress")(function* <E, R>(
  candidates: ReadonlyArray<Candidate>,
  progressOf: (config: MigrationConfig) => Effect.Effect<Migrations, E, R>,
) {
  const each = yield* Effect.forEach(yield* withTables(fitting(candidates)), ({ config, name }) =>
    Effect.map(progressOf(config), ({ applied, pending, unknown }) => {
      const named = Array.map((migration: string) => `${name}/${migration}`);
      return { applied, pending: named(pending), unknown: named(unknown) };
    }),
  );
  return {
    applied: Number.sumAll(Array.map(each, Struct.get("applied"))),
    pending: Array.flatMap(each, Struct.get("pending")),
    unknown: Array.flatMap(each, Struct.get("unknown")),
  } satisfies Migrations;
});
