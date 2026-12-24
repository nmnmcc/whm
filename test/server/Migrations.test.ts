/** What happens to the tables of an installation that holds something. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, Layer, Path, Record } from "effect";
import { SqlClient } from "effect/sql";

import * as Postgres from "#server/database/Postgres";

import * as TestDatabase from "../support/database.ts";

const migration = (...statements: ReadonlyArray<string>) => Array.join(statements, ";--> statement-breakpoint\n");

/** Two migrations of a table with a rule that waits for the end of its transaction, as those of the books do. */
const books = {
  "20260101000000_books": migration(
    "create table books (id int primary key, total int not null)",
    "create function checked() returns trigger language plpgsql as 'begin return null; end'",
    "create constraint trigger consistent after insert or update on books deferrable initially deferred for each row execute function checked()",
    "insert into books values (1, 0)",
  ),
  "20260102000000_notes": migration("update books set total = 1", "alter table books add column note text"),
};

layer(Layer.merge(NodeServices.layer, TestDatabase.copying))("Migrations", (test) => {
  test.effect("change a table after they have changed what it holds", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const folder = yield* files.makeTempDirectoryScoped();
      yield* Effect.forEach(Record.toEntries(books), ([name, statements]) =>
        Effect.andThen(
          files.makeDirectory(path.join(folder, name)),
          files.writeFileString(path.join(folder, name, "migration.sql"), statements),
        ),
      );
      const database = yield* TestDatabase.empty;

      yield* Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql.withTransaction(Postgres.migrate({ migrationsFolder: folder }));
        assert.deepStrictEqual(yield* sql`select total, note from books`, [{ total: 1, note: null }]);
        // oxlint-disable-next-line effecttsgo/strict-effect-provide -- The database is made within the test.
      }).pipe(Effect.provide(TestDatabase.layerOf(database)));
    }),
  );
});
