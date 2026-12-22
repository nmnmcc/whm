/** Connects to the PostgreSQL of an installation, and brings its tables up to date. */
import { PgClient } from "@effect/sql-pg";
import * as Drizzle from "drizzle-orm/effect-postgres";
import { migrate } from "drizzle-orm/effect-postgres/migrator";
import { Config, Effect, Layer, Path } from "effect";

import { Database, Queries } from "./Database.ts";
import { relations } from "./relations.ts";

/** A query that fails is told without its values, as these are what customers wrote, and who they are. */
const drizzle = Drizzle.makeWithDefaults({ relations, paramsInErrors: false });

/** The database behind a connection pool. */
export const layer = Database.layer.pipe(Layer.provide(Layer.effect(Queries, drizzle)));

/** The connection pool described by `WSCTL_DATABASE_URL`. */
export const layerClient = PgClient.layerConfig({
  url: Config.Redacted("WSCTL_DATABASE_URL"),
  maxConnections: Config.Int("WSCTL_DATABASE_CONNECTIONS").pipe(Config.withDefault(20)),
  applicationName: Config.succeed("wsctl"),
});

/** Brings the tables up to date. */
export const migrations = Effect.gen(function* () {
  const path = yield* Path.Path;
  const migrationsFolder = yield* path.fromFileUrl(new URL("../../../drizzle", import.meta.url));
  yield* migrate(yield* drizzle, { migrationsFolder });
}).pipe(Effect.orDie, Effect.withSpan("Database.migrations"));
