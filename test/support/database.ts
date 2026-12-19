/** A database of its own for each group of tests, copied from a migrated template. */
import { NodeServices } from "@effect/platform-node";
import { PgClient } from "@effect/sql-pg";
import { Config, Effect, Layer } from "effect";
import { SecureRandom } from "effect/crypto";
import { SqlClient } from "effect/sql";

import { Database, migrations } from "#server/database/Database";

const layerOf = (name: string) =>
  PgClient.layerConfig({
    url: Config.Redacted("WHM_TEST_DATABASE_URL"),
    database: Config.succeed(name),
    maxConnections: Config.succeed(8),
  });

const server = layerOf("postgres");
const template = "whm_template";

const created = Layer.effectDiscard(
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`drop database if exists ${sql(template)} with (force)`;
    yield* sql`create database ${sql(template)}`;
  }),
).pipe(Layer.provide(server));

/** Makes the template afresh. */
export const layerTemplate = Layer.effectDiscard(migrations).pipe(
  Layer.provide([layerOf(template).pipe(Layer.provide(created)), NodeServices.layer]),
);

const copy = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const random = yield* SecureRandom.SecureRandom;
  const name = `whm_test_${yield* random.uuidV4()}`;
  yield* Effect.acquireRelease(sql`create database ${sql(name)} template ${sql(template)}`, () =>
    Effect.orDie(sql`drop database ${sql(name)} with (force)`),
  );
  return layerOf(name);
});

/** An empty, migrated database. */
export const layer = Database.layer.pipe(
  Layer.provideMerge(Layer.unwrap(copy).pipe(Layer.provide([server, SecureRandom.layerWebCrypto]))),
);
