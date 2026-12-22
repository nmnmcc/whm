/** A database of its own for each group of tests, copied from a migrated template. */
import { NodeServices } from "@effect/platform-node";
import { PgClient } from "@effect/sql-pg";
import { Array, Config, Effect, Layer } from "effect";
import { SecureRandom } from "effect/crypto";
import { SqlClient } from "effect/sql";

import * as Postgres from "#server/database/Postgres";
import * as Installed from "#server/plugins/Installed";
import * as Tables from "#server/plugins/Tables";

/** A client of one database. */
export const layerOf = (name: string) =>
  PgClient.layerConfig({
    url: Config.Redacted("WSCTL_TEST_DATABASE_URL"),
    database: Config.succeed(name),
    maxConnections: Config.succeed(8),
  });

const server = layerOf("postgres");
const template = "wsctl_template";

const created = Layer.effectDiscard(
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`drop database if exists ${sql(template)} with (force)`;
    yield* sql`create database ${sql(template)}`;
  }),
).pipe(Layer.provide(server));

/** Makes the template afresh, with the tables of wsctl and of the plugins that come with it. */
export const layerTemplate = Layer.effectDiscard(
  Effect.andThen(
    Postgres.migrations,
    Effect.flatMap(Installed.bundledHere, (bundled) => Tables.migrations(bundled, Postgres.migrate)),
  ),
).pipe(Layer.provide([layerOf(template).pipe(Layer.provide(created)), NodeServices.layer]));

/** The name of a copy, which is there as long as its scope. */
export const copy = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const random = yield* SecureRandom.SecureRandom;
  const name = `wsctl_test_${yield* random.uuidV4()}`;
  yield* Effect.acquireRelease(sql`create database ${sql(name)} template ${sql(template)}`, () =>
    Effect.orDie(sql`drop database ${sql(name)} with (force)`),
  );
  return name;
});

/**
 * Waits until somebody waits for a lock in the database of the test. PostgreSQL has one list of all who wait on a
 * server, in which those of the tests that run beside this one are as well.
 */
export const blocked = SqlClient.SqlClient.use(
  (sql) => sql`select from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
).pipe(Effect.repeat({ while: Array.isReadonlyArrayEmpty }));

/** What `copy` works with. It is needed until the copy is gone. */
export const copying = Layer.merge(server, SecureRandom.layerWebCrypto);

/** An empty, migrated database. */
export const layer = Postgres.layer.pipe(
  Layer.provideMerge(Layer.unwrap(Effect.map(copy, layerOf)).pipe(Layer.provide(copying))),
);
