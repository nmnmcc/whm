/** Brings the tables up to date of PostgreSQL within the process, as `Postgres.ts` does those of a real one. */
import { PgliteClient } from "@effect/sql-pglite";
import * as Drizzle from "drizzle-orm/effect-pglite";
import { migrate as migrateWith } from "drizzle-orm/effect-pglite/migrator";
import type { MigrationConfig } from "drizzle-orm/migrator";
import { Array, Effect, FileSystem, Path, String } from "effect";

import * as Queue from "./Queue.ts";
import { relations } from "./relations.ts";

export const drizzle = Drizzle.makeWithDefaults({ relations });

/** Runs the migrations that are in a folder, such as those of a plugin. */
export const migrate = (config: MigrationConfig) =>
  Effect.flatMap(drizzle, (database) => migrateWith(database, config));

/** Makes the tables of wsctl and of its queue. Each migration is run as a whole, which is faster than one statement after the other. */
export const migrations = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { pglite } = yield* PgliteClient.PgliteClient;
  const directory = yield* path.fromFileUrl(new URL("../../../drizzle", import.meta.url));
  const folders = Array.filter(yield* files.readDirectory(directory), String.startsWith("20"));
  yield* Effect.forEach(Array.sort(folders, String.Order), (folder) =>
    Effect.flatMap(files.readFileString(path.join(directory, folder, "migration.sql")), (statements) =>
      Effect.promise(() => pglite.exec(statements)),
    ),
  );
  yield* Queue.migrations;
}).pipe(Effect.orDie, Effect.withSpan("Database.migrations"));
