import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { Array, Effect, FileSystem, pipe, Record, String, Struct } from "effect";

import { ProgramRule } from "#domain/Errors";
import * as tables from "#server/database/schema/index";

/** Where rules are only named. */
const naming = ["src/domain/Errors.ts", "src/localization/catalogs/"];

/** Text that is compared with a secret letter by letter. Whether there is one at all may be asked so. */
const letterByLetter =
  /Redacted\.value\([^()]*\)\s*[!=]==(?!\s*"")|[!=]==\s*Redacted\.value|timingSafeEqual|\bmac\.verify\(/;

/** Every file of the sources and of the plugins that come with wsctl, with what is in it. */
const sources = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const within = (directory: string) =>
    Effect.map(
      files.readDirectory(directory),
      Array.map((name) => `${directory}/${name}`),
    );
  const plugins = Array.map(
    Array.flatten(yield* Effect.all([within("plugins"), within("plugins/templates")])),
    (plugin) => `${plugin}/src`,
  );
  const directories = yield* Effect.filter(["src", ...plugins], (directory) => files.exists(directory));
  return yield* Effect.forEach(directories, (directory) =>
    Effect.flatMap(files.readDirectory(directory, { recursive: true }), (paths) =>
      Effect.forEach(Array.filter(paths, String.endsWith(".ts")), (path) =>
        Effect.map(files.readFileString(`${directory}/${path}`), (source) => ({
          path: `${directory}/${path}`,
          source,
        })),
      ),
    ),
  ).pipe(Effect.map(Array.flatten));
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
/** What is sealed or digested, and what says only yes or no, or when. */
const harmless = ["bytea", "boolean", "timestamptz"];

layer(NodeServices.layer)("Secrets", (it) => {
  it.effect("are nowhere in the database as text", () =>
    Effect.sync(() => {
      const plain = pipe(
        Record.values(tables),
        Array.filter((table) => is(table, PgTable)),
        Array.flatMap((table) => {
          const { columns, name } = getTableConfig(table);
          return Array.map(
            Array.filter(
              columns,
              (column) => likeSecrets.test(column.name) && !Array.contains(harmless, column.getSQLType()),
            ),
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
        "services.ssh_key",
        "settings.key",
        "signing_keys.public_key",
        "stores.access_key",
        // It says which record it is.
        "merger_records.key",
        // It is worth something only to the session or the key that chose it.
        "kept_calls.key",
      ]);
    }),
  );

  it.effect("are compared in one place, which takes as long for each guess", () =>
    Effect.gen(function* () {
      const comparing = Array.filter(yield* sources, ({ source }) => letterByLetter.test(source));
      assert.deepStrictEqual(Array.map(comparing, Struct.get("path")), ["src/server/security/Sameness.ts"]);
    }),
  );
});
