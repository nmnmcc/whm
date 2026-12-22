/** Connects to the PostgreSQL of an installation, and brings its tables up to date. */
import { PgClient } from "@effect/sql-pg";
import * as Drizzle from "drizzle-orm/effect-postgres";
import { migrate } from "drizzle-orm/effect-postgres/migrator";
import { Array, Config, Effect, FileSystem, Layer, Order, Path, Struct } from "effect";
import { SqlClient } from "effect/sql";

import type { Migrations } from "#domain/Health";

import * as Variables from "../Variables.ts";
import { Database, Queries } from "./Database.ts";
import { relations } from "./relations.ts";

/** A query that fails is told without its values, as these are what customers wrote, and who they are. */
const drizzle = Drizzle.makeWithDefaults({ relations, paramsInErrors: false });

/** The database behind a connection pool. */
export const layer = Database.layer.pipe(Layer.provide(Layer.effect(Queries, drizzle)));

/** The connection pool described by `WSCTL_DATABASE_URL`. */
export const layerClient = PgClient.layerConfig({
  url: Variables.databaseUrl.config,
  maxConnections: Variables.databaseConnections.config,
  applicationName: Config.succeed("wsctl"),
});

const folder = Path.Path.use((path) => path.fromFileUrl(new URL("../../../drizzle", import.meta.url)));

/** Brings the tables up to date. */
export const migrations = Effect.gen(function* () {
  yield* migrate(yield* drizzle, { migrationsFolder: yield* folder });
}).pipe(Effect.orDie, Effect.withSpan("Database.migrations"));

/** How many migrations the database has, and the names of those that it still lacks. */
export const progress = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* Effect.orDie(folder);
  const names = yield* files
    .readDirectory(directory)
    .pipe(
      Effect.flatMap(Effect.filter((name) => files.exists(path.join(directory, name, "migration.sql")))),
      Effect.orDie,
    );
  // The first migration makes this table.
  const known = yield* sql`select from pg_tables where schemaname = 'drizzle' and tablename = '__drizzle_migrations'`;
  const applied = Array.isReadonlyArrayEmpty(known)
    ? []
    : yield* sql<{ name: string }>`select name from drizzle.__drizzle_migrations`;
  const pending = Array.difference(names, Array.map(applied, Struct.get("name")));
  return { applied: applied.length, pending: Array.sort(pending, Order.String) } satisfies Migrations;
}).pipe(Effect.withSpan("Database.progress"));
