/**
 * The tables of plugins. Each plugin has its own in a schema named after it,
 * which its migrations bring up to date after those of wsctl. Their changes
 * are noted as those of every table of wsctl are, so that an answer that was
 * made from them is not given again once they change.
 */
import type { MigrationConfig } from "drizzle-orm/migrator";
import { Array, Effect, Path, Result, Schema } from "effect";
import { SqlClient } from "effect/sql";

import { schemaOf } from "#domain/Plugins";

import { type Candidate, loadable } from "./Loader.ts";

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

/**
 * Brings the tables of the plugins up to date, with `migrate` of the driver
 * that connects to PostgreSQL. Nothing is migrated if a plugin cannot be
 * loaded.
 */
export const migrations = Effect.fn("Plugins.migrations")(function* <E, R>(
  candidates: ReadonlyArray<Candidate>,
  migrate: (config: MigrationConfig) => Effect.Effect<unknown, E, R>,
) {
  const path = yield* Path.Path;
  const withTables = Array.filterMap(yield* loadable(candidates), ({ candidate: { directory }, plugin }) =>
    plugin.migrations === undefined
      ? Result.failVoid
      : Result.succeed({ name: plugin.name, directory, folder: plugin.migrations }),
  );
  yield* Effect.forEach(
    withTables,
    ({ directory, folder, name }) =>
      directory === null
        ? Effect.die(`The migrations of ${name} are nowhere to be found, as it lies in no directory.`)
        : Effect.andThen(
            migrate({ migrationsFolder: path.join(directory, folder), ...recordOf(name) }),
            noted(schemaOf(name)),
          ),
    { discard: true },
  );
}, Effect.orDie);
