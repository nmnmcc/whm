/** Connects to the PostgreSQL of an installation, and brings its tables up to date. */
import { PgClient } from "@effect/sql-pg";
import * as Drizzle from "drizzle-orm/effect-postgres";
import { migrate as migrateWith } from "drizzle-orm/effect-postgres/migrator";
import type { MigrationConfig } from "drizzle-orm/migrator";
import { Array, Config, Effect, FileSystem, identity, Layer, Order, Path, Stream, Struct } from "effect";
import { SqlClient } from "effect/sql";

import type { Migrations } from "#domain/Health";

import * as Variables from "../Variables.ts";
import { Database, Queries } from "./Database.ts";
import * as Queue from "./Queue.ts";
import { relations } from "./relations.ts";
import { channel } from "./TableChanges.ts";

/** A query that fails is told without its values, as these are what customers wrote, and who they are. */
const drizzle = Drizzle.makeWithDefaults({ relations, paramsInErrors: false });

/** The database behind a connection pool. */
export const layer = Database.layer.pipe(Layer.provide(Layer.effect(Queries, drizzle)));

/** By this name the server of PostgreSQL knows the connections of wsctl. */
export const applicationName = "wsctl";

/** The connection pool described by `WSCTL_DATABASE_URL`. */
export const layerClient = PgClient.layerConfig({
  url: Variables.databaseUrl.config,
  maxConnections: Variables.databaseConnections.config,
  applicationName: Config.succeed(applicationName),
});

/**
 * Within a transaction, the migrator would begin another one, which is a savepoint. A value that a migration adds to an
 * enumeration is of no use to the next one there, but it is in the transaction that made the enumeration.
 */
const withoutSavepoints = (client: PgClient.PgClient): PgClient.PgClient =>
  new Proxy(client, {
    get: (target, name) => (name === "withTransaction" ? identity : Reflect.get(target, name)),
  });

/**
 * Runs the migrations that are in a folder, such as those of a plugin, as a part of a transaction: either all of what is
 * in it is done, or nothing.
 *
 * PostgreSQL alters no table for which a rule still waits for the end of the transaction, so what a migration has changed
 * would keep it, or a later one, from altering the table. So each rule is checked with the statement meanwhile, and a
 * migration that has to break one for a moment says so itself.
 */
export const migrate = Effect.fnUntraced(function* (config: MigrationConfig) {
  const client = withoutSavepoints(yield* PgClient.PgClient);
  const database = yield* Effect.provideService(drizzle, PgClient.PgClient, client);
  yield* client`set constraints all immediate`;
  yield* migrateWith(database, config);
  yield* client`set constraints all deferred`;
});

const folder = Path.Path.use((path) => path.fromFileUrl(new URL("../../../drizzle", import.meta.url)));

/** Brings the tables of wsctl up to date, as a part of a transaction. */
export const migrations = Effect.gen(function* () {
  yield* migrate({ migrationsFolder: yield* folder });
  yield* Queue.migrations;
}).pipe(Effect.orDie, Effect.withSpan("Database.migrations"));

/** The names of migrations that this version knows, compared with those that the database has. */
const compared = (known: ReadonlyArray<string>, applied: ReadonlyArray<string>): Migrations => ({
  applied: applied.length,
  pending: Array.sort(Array.difference(known, applied), Order.String),
  unknown: Array.sort(Array.difference(applied, known), Order.String),
});

/**
 * How many of the migrations in a folder the database has, the names of those that it still lacks, and of those that it
 * has and only another version knows.
 */
export const progressOf = Effect.fn("Database.progress")(function* ({
  migrationsFolder: directory,
  migrationsSchema = "drizzle",
  migrationsTable = "__drizzle_migrations",
}: MigrationConfig) {
  const sql = yield* SqlClient.SqlClient;
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const names = yield* files
    .readDirectory(directory)
    .pipe(
      Effect.flatMap(Effect.filter((name) => files.exists(path.join(directory, name, "migration.sql")))),
      Effect.orDie,
    );
  // The first migration makes this table.
  const history =
    yield* sql`select from pg_tables where schemaname = ${migrationsSchema} and tablename = ${migrationsTable}`;
  const applied = Array.isReadonlyArrayEmpty(history)
    ? []
    : yield* sql<{ name: string }>`select name from ${sql(migrationsSchema)}.${sql(migrationsTable)}`;
  return compared(names, Array.map(applied, Struct.get("name")));
});

/** The same of the migrations of wsctl, with those of the queue. */
export const progress = Effect.gen(function* () {
  const own = yield* progressOf({ migrationsFolder: yield* Effect.orDie(folder) });
  const queue = yield* Queue.progress;
  const jobs = compared(queue.known, queue.applied);
  return {
    applied: own.applied + jobs.applied,
    pending: [...own.pending, ...jobs.pending],
    unknown: [...own.unknown, ...jobs.unknown],
  } satisfies Migrations;
});

/** Comes at once, and whenever the tables may have changed since. */
export const announcements = PgClient.PgClient.use((client) =>
  Effect.map(client.listen(channel), (told) => Stream.concat(Stream.make(null), Stream.fromQueue(told))),
).pipe(Stream.unwrap);
