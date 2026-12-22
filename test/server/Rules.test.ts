import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { Array, Effect, FileSystem, pipe, Record, String, Struct } from "effect";

import { ProgramRule } from "#domain/Errors";
import * as tables from "#server/database/schema/index";

/** Where rules are only named. */
const naming = ["domain/Errors.ts", "localization/catalogs/"];

/** Text that is compared with a secret letter by letter. Whether there is one at all may be asked so. */
const letterByLetter =
  /Redacted\.value\([^()]*\)\s*[!=]==(?!\s*"")|[!=]==\s*Redacted\.value|timingSafeEqual|\bmac\.verify\(/;

/** Every file of the sources, with what is in it. */
const sources = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const paths = Array.filter(yield* files.readDirectory("src", { recursive: true }), String.endsWith(".ts"));
  return yield* Effect.forEach(paths, (path) =>
    Effect.map(files.readFileString(`src/${path}`), (source) => ({ path, source })),
  );
});

layer(NodeServices.layer)("The rules", (it) => {
  it.effect("are each enforced somewhere", () =>
    Effect.gen(function* () {
      const enforcing = Array.filter(
        yield* sources,
        ({ path }) => !Array.some(naming, (name) => String.startsWith(name)(path)),
      );
      assert.deepStrictEqual(
        Array.filter(
          ProgramRule.literals,
          (rule) => !Array.some(enforcing, ({ source }) => String.includes(`"${rule}"`)(source)),
        ),
        [],
      );
    }),
  );
});

/** How columns with a secret are called. */
const likeSecrets = /secret|token|password|credential|(^|_)(key|pin|code|grant|job)$/;

layer(NodeServices.layer)("Secrets", (it) => {
  it.effect("are nowhere in the database as text", () =>
    Effect.sync(() => {
      const plain = pipe(
        Record.values(tables),
        Array.filter((table) => is(table, PgTable)),
        Array.flatMap((table) => {
          const { columns, name } = getTableConfig(table);
          return Array.map(
            Array.filter(columns, (column) => likeSecrets.test(column.name) && column.getSQLType() !== "bytea"),
            (column) => `${name}.${column.name}`,
          );
        }),
      );
      assert.sameMembers(plain, [
        // Of passwords there is only a hash.
        "admins.password_hash",
        "former_passwords.password_hash",
        "users.password_hash",
        // These are called so, and everybody may know them.
        "affiliates.code",
        "backup_plan.public_key",
        "currencies.code",
        "fields.key",
        "options.module_key",
        "promotions.code",
        "settings.key",
        "stores.access_key",
        // It is worth something only to the session or the key that chose it.
        "kept_calls.key",
      ]);
    }),
  );

  it.effect("are compared in one place, which takes as long for each guess", () =>
    Effect.gen(function* () {
      const comparing = Array.filter(yield* sources, ({ source }) => letterByLetter.test(source));
      assert.deepStrictEqual(Array.map(comparing, Struct.get("path")), ["server/security/Sameness.ts"]);
    }),
  );
});
