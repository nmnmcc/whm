/** What wsctl needs, as the guides say it and as the program finds it. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, ConfigProvider, Effect, FileSystem, Path, Record, String, Struct } from "effect";

import * as Requirements from "#server/Requirements";
import * as Variables from "#server/Variables";

const read = (path: string) => FileSystem.FileSystem.use((files) => files.readFileString(path));

/** The first cells of all rows of tables in a text that begin in some way. */
const rows = (text: string, beginning: string): ReadonlyArray<string> =>
  Array.filter(
    Array.map(Array.fromIterable(String.matchAll(/^\| (.+?) +\|/gm)(text)), ([, cell = ""]) => cell),
    String.startsWith(beginning),
  );

const below = (guide: string, heading: string): string =>
  Array.headNonEmpty(String.split(Array.lastNonEmpty(String.split(guide, `\n## ${heading}\n`)), "\n## "));

const unfit = (env: Readonly<Record<string, string>>) =>
  Variables.problems.pipe(Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ env })));

const right = {
  WSCTL_DATABASE_URL: "postgres:///wsctl?host=/run/postgresql",
  WSCTL_SECRET_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
  WSCTL_URL: "https://my.example.com",
  WSCTL_DATA_DIR: "/var/lib/wsctl",
};

/** What is said of some plugins, and whether they are all right. */
const saidOf = (...found: Parameters<typeof Requirements.ofFound>[0]) =>
  Array.map(Requirements.ofFound(found), ({ ok, says }) => [ok, says]);

layer(NodeServices.layer)("What wsctl needs", (it) => {
  it.effect("is what the guide of the installation says", () =>
    Effect.gen(function* () {
      const needed = below(yield* read("docs/installation.md"), "What you need");
      const said = Array.drop(Array.map(rows(needed, ""), String.replaceAll("`", "")), 2);
      assert.deepStrictEqual(said, Record.values(Requirements.needs));
    }),
  );

  it.effect("is configured with the variables that the guide has, and with no others", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const known = Array.map(Variables.all, Struct.get("name"));
      const guide = rows(yield* read("docs/configuration.md"), "`WSCTL_");
      // Whoever only runs wsctl has no use for this one.
      const ofDevelopers = [Variables.viteUrl.name];
      assert.sameMembers(Array.map(guide, String.replaceAll("`", "")), Array.difference(known, ofDevelopers));

      const sources = Array.filter(yield* files.readDirectory("src", { recursive: true }), String.endsWith(".ts"));
      const named = yield* Effect.forEach(sources, (source) =>
        Effect.map(read(path.join("src", source)), (text) =>
          Array.map(Array.fromIterable(String.matchAll(/WSCTL_[A-Z]+(?:_[A-Z]+)*/g)(text)), ([name]) => name),
        ),
      );
      // Each of these is for one command, which only whoever moves in needs.
      const once = ["ADMIN_PASSWORD", "IMPORT_IDENTIFIER", "IMPORT_SECRET", "IMPORT_ACCESS_KEY"];
      assert.sameMembers(Array.dedupe(Array.flatten(named)), [...known, ...Array.map(once, (name) => `WSCTL_${name}`)]);
    }),
  );

  it.effect("is complete with four variables, and with one more for a mail server", () =>
    Effect.gen(function* () {
      assert.isEmpty(yield* unfit(right));
      const [lacking] = yield* unfit({ ...right, WSCTL_SMTP_HOST: "mail.example.com" });
      assert.match(lacking ?? "", /^WSCTL_MAIL_FROM is not set\./);
    }),
  );

  it.effect.each([
    ["WSCTL_DATABASE_URL", "mysql://localhost/wsctl"],
    ["WSCTL_DATABASE_CONNECTIONS", "0"],
    ["WSCTL_SECRET_KEY", "c2hvcnQ="],
    ["WSCTL_URL", "http://my.example.com"],
    ["WSCTL_PORT", "http"],
    ["WSCTL_TRUSTED_PROXIES", "proxy.example.com"],
    ["WSCTL_SMTP_TLS", "ssl"],
    ["WSCTL_PLUGINS", "../acme"],
  ] as const)("does not take %s as %s, and does not repeat it", ([name, value]) =>
    Effect.gen(function* () {
      const problems = yield* unfit({ ...right, [name]: value });
      assert.strictEqual(problems.length, 1);
      assert.match(problems[0] ?? "", new RegExp(`^${name} cannot be used as it is\\. It needs `));
      assert.notInclude(problems[0] ?? "", ` ${value}`);
    }),
  );

  it.effect("tells which plugins are there besides its own, and which of them does not load", () =>
    Effect.sync(() => {
      const own = { name: "stripe", source: "bundled", problems: [] } as const;
      const pay = { name: "acme-pay", source: "npm", problems: [] } as const;
      assert.deepStrictEqual(saidOf(own), [[true, "The plugins"]]);
      assert.deepStrictEqual(saidOf(own, pay), [[true, "The plugins, acme-pay among them"]]);
      const broken = { ...pay, problems: ["Reading it failed: Error: No key.\n    at index.js:7"] };
      assert.deepStrictEqual(saidOf(own, broken), [
        [
          false,
          "The plugin acme-pay cannot be loaded (Reading it failed: Error: No key.). Correct it, or take it out of WSCTL_PLUGINS.",
        ],
      ]);
    }),
  );

  it.effect("tells which PostgreSQL it found, and which it needs", () =>
    Effect.sync(() => {
      assert.deepStrictEqual(Requirements.judged({ version: "16.9", major: 16, available: [] }), [
        { name: "PostgresTooOld", ok: false, says: "PostgreSQL 16 found, 18 needed." },
      ]);
      const judged = Array.map([["pg_trgm"], ["btree_gist", "pg_trgm"]], (available) =>
        Array.map(Requirements.judged({ version: "18.0", major: 18, available }), Struct.get("ok")),
      );
      assert.deepStrictEqual(judged, [
        [true, false],
        [true, true],
      ]);
    }),
  );
});
