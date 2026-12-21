/** Connects to the PostgreSQL of an installation, and brings its tables up to date. */
import { PgClient } from "@effect/sql-pg";
import * as Drizzle from "drizzle-orm/effect-postgres";
import { migrate as migrateWith } from "drizzle-orm/effect-postgres/migrator";
import type { MigrationConfig } from "drizzle-orm/migrator";
import { Config, Effect, Layer, Path } from "effect";

import { Database, Queries } from "./Database.ts";
import { relations } from "./relations.ts";

const drizzle = Drizzle.makeWithDefaults({ relations });

/** The database behind a connection pool. */
export const layer = Database.layer.pipe(Layer.provide(Layer.effect(Queries, drizzle)));

/** The connection pool described by `WSCTL_DATABASE_URL`. */
export const layerClient = PgClient.layerConfig({
  url: Config.Redacted("WSCTL_DATABASE_URL"),
  maxConnections: Config.Int("WSCTL_DATABASE_CONNECTIONS").pipe(Config.withDefault(20)),
  applicationName: Config.succeed("wsctl"),
});

/** Runs the migrations that are in a folder, such as those of a plugin. */
export const migrate = (config: MigrationConfig) =>
  Effect.flatMap(drizzle, (database) => migrateWith(database, config));

/** Brings the tables of wsctl up to date. */
export const migrations = Effect.gen(function* () {
  const path = yield* Path.Path;
  yield* migrate({ migrationsFolder: yield* path.fromFileUrl(new URL("../../../drizzle", import.meta.url)) });
}).pipe(Effect.orDie, Effect.withSpan("Database.migrations"));
