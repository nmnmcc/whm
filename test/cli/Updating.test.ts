/** How an installation goes from one version of wsctl to the next, and back, as whoever runs it sees it. */
import { NodeHttpClient, NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Exit, Fiber, FileSystem, Layer, Path, Record, Schedule, Schema, Struct } from "effect";
import type { SqlClient } from "effect/sql";

import { Status } from "#domain/Health";

import * as TestDatabase from "../support/database.ts";
import { type Environment, installedBy, isServing, meddle, only, release, run, serving } from "../support/program.ts";

const told = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.toCodecJson(Status)));

const rename = (sql: SqlClient.SqlClient, name: string) => sql`update admins set name = ${name} returning name`;
const names = (env: Environment) =>
  Effect.map(
    meddle(env, (sql) => sql<{ name: string }>`select name from admins`),
    Array.map(Struct.get("name")),
  );
const versionsOf = (env: Environment) =>
  meddle(
    env,
    (sql) => sql<{ version: string; backup: string | null }>`select version, backup from versions order by id`,
  );

const settled = Layer.mergeAll(NodeServices.layer, NodeHttpClient.layerFetch, TestDatabase.copying);

/** A plugin with a table, as whoever runs wsctl has it in a directory. */
const guestbook = {
  "package.json": `{
    "name": "wsctl-guestbook",
    "version": "1.0.0",
    "type": "module",
    "exports": "./index.js",
    "peerDependencies": { "@nmnmcc/wsctl": "*" }
  }`,
  "index.js": `
    import { Plugin } from "@nmnmcc/wsctl/plugin";

    export default Plugin.make({
      name: "guestbook",
      texts: { en: { about: "Keeps what guests write." } },
      provides: {},
      migrations: "drizzle",
    });
  `,
  "drizzle/20260101000000_guests/migration.sql":
    "create schema guestbook;--> statement-breakpoint\ncreate table guestbook.guests (name text not null);",
};

/** A plugin that brings a registrar and a payment provider. */
const nameShop = {
  "package.json": `{
    "name": "wsctl-name-shop",
    "version": "1.0.0",
    "type": "module",
    "exports": "./index.js",
    "peerDependencies": { "@nmnmcc/wsctl": "*", "effect": "*" }
  }`,
  "index.js": `
    import { Failure, Gateway, Plugin, Registrar } from "@nmnmcc/wsctl/plugin";
    import { Schema } from "effect";

    const settings = Schema.Struct({});
    const open = () => Failure.unsupported("Nobody sells here.");
    const words = { label: "Name Shop", about: "Sells names.", settings: {} };
    const names = Registrar.make({ settings, abilities: [], fields: {}, open });
    const till = Gateway.make({ settings, means: "online", open });

    export default Plugin.make({
      name: "name-shop",
      texts: { en: { about: "Sells names.", registrars: { names: words }, gateways: { till: { ...words, pay: "Pay" } } } },
      provides: { registrars: { names }, gateways: { till } },
    });
  `,
};

const write = Effect.fnUntraced(function* (directory: string, written: Readonly<Record<string, string>>) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* Effect.forEach(Record.toEntries(written), ([name, text]) => {
    const file = path.join(directory, name);
    return Effect.andThen(
      files.makeDirectory(path.dirname(file), { recursive: true }),
      files.writeFileString(file, text),
    );
  });
});

/** Each command is a process, and versions are whole copies of the source. */
const patience = 180_000;

// Processes take real time.
layer(settled, { excludeTestServices: true })("An update", (it) => {
  it.effect(
    "keeps what was there before, and leads back to it",
    () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const old = yield* release("1.0.0");
        const next = yield* release("1.1.0", {
          migrations: {
            "29990101000000_nicknames":
              "alter table admins add column nickname text;--> statement-breakpoint\nselect pg_sleep(2);",
          },
        });
        const env = yield* installedBy(old);
        const attached = path.join(env.WSCTL_DATA_DIR, "attachments");
        yield* files.makeDirectory(attached, { recursive: true });
        yield* files.writeFileString(path.join(attached, "one"), "One");
        // Three backups are kept. The oldest one goes, but cannot, and what somebody made by hand is left alone.
        const backups = path.join(env.WSCTL_DATA_DIR, "backups");
        const stubborn = "wsctl-20260101T000000Z";
        const made = [stubborn, "wsctl-20260102T000000Z", "wsctl-20260103T000000Z", "by-hand"];
        yield* Effect.forEach(made, (name) => write(path.join(backups, name), { "database.dump": "" }));
        yield* Effect.acquireRelease(files.chmod(path.join(backups, stubborn), 0o500), () =>
          Effect.ignore(files.chmod(path.join(backups, stubborn), 0o700)),
        );
        assert.deepStrictEqual(yield* run(["migrate"], env, old), { out: "", err: "", code: 0 });
        const server = yield* serving(env, old);

        // Somebody is about to end what they do. It is part of what the update finds.
        const early = yield* Effect.forkScoped(
          meddle(env, (sql) => sql.withTransaction(Effect.tap(rename(sql, "Grace"), Effect.sleep("4 seconds")))),
        );
        yield* Effect.sleep("500 millis");
        const updating = yield* Effect.forkScoped(run(["migrate"], env, next));
        // Another version is about to write while the tables change.
        const isHeld = meddle(
          env,
          (sql) => sql`select from pg_locks where mode = 'ExclusiveLock' and relation = 'admins'::regclass and granted`,
        );
        yield* Effect.retry(Effect.filterOrFail(isHeld, Array.isReadonlyArrayNonEmpty), {
          schedule: Schedule.spaced("50 millis"),
          times: 600,
        });
        const late = yield* Effect.exit(
          meddle(env, (sql) =>
            sql.withTransaction(Effect.andThen(sql`set local application_name = 'wsctl'`, rename(sql, "Eve"))),
          ),
        );
        assert(Exit.isFailure(late));
        yield* Fiber.join(early);

        const updated = yield* Fiber.join(updating);
        assert.deepStrictEqual({ err: updated.err, code: updated.code }, { err: "", code: 0 });
        const [, now] = yield* versionsOf(env);
        const backup = path.join(backups, now?.backup ?? "");
        assert.include(yield* files.readDirectory(backups), "by-hand");
        assert.include(updated.out, `wsctl 1.1.0. What was there before is in ${backup}`);
        assert.include(updated.out, "goes back to 1.0.0");
        assert.sameMembers(yield* files.readDirectory(backup), ["database.dump", "attachments"]);
        assert.deepStrictEqual(yield* names(env), ["Grace"]);
        const logged = yield* meddle(
          env,
          (sql) => sql`select actor, activity from activities where activity->>'_tag' = 'VersionChanged'`,
        );
        assert.deepStrictEqual(logged, [
          {
            actor: "system",
            activity: { _tag: "VersionChanged", from: "1.0.0", to: "1.1.0", backup: path.basename(backup) },
          },
        ]);

        // The version before does not work with tables that it does not know, neither now nor from the start.
        const newer =
          /^The tables are those of a newer version, which applied 29990101000000_nicknames\. Start that one, or [^\n]+\n$/;
        const over = yield* Fiber.join(server);
        assert.strictEqual(
          over.err,
          "The tables were made ready for another version of wsctl or of a plugin. Start that one.\n",
        );
        assert.strictEqual(over.code, 78);
        const again = yield* run(["serve"], env, old);
        assert.match(again.err, newer);
        assert.strictEqual(again.code, 78);

        yield* meddle(env, (sql) => rename(sql, "Mallory"));
        yield* files.remove(path.join(attached, "one"));
        yield* files.writeFileString(path.join(attached, "two"), "Two");
        const back = yield* run(["rollback", "--yes"], env, next);
        assert.deepStrictEqual({ err: back.err, code: back.code }, { err: "", code: 0 });
        assert.match(back.out, /^The data is that of wsctl 1\.0\.0 again, as of [^\n]+\. Start that version now\.$/m);
        assert.deepStrictEqual(yield* names(env), ["Grace"]);
        assert.deepStrictEqual(yield* files.readDirectory(attached), ["one"]);
        assert.strictEqual(yield* files.readFileString(path.join(attached, "one")), "One");
        assert.deepStrictEqual(yield* versionsOf(env), [{ version: "1.0.0", backup: null }]);
        const [, replaced = ""] = / is kept in (\S+)\.\n$/.exec(back.out) ?? [];
        assert.deepStrictEqual(yield* files.readDirectory(path.join(replaced, "attachments")), ["two"]);

        yield* serving(env, old);
        const { migrations } = yield* told((yield* run(["status", "--json"], env, old)).out);
        assert.isEmpty([...migrations.pending, ...migrations.unknown]);
        const further = yield* run(["rollback", "--yes"], env, old);
        assert.deepStrictEqual(further, {
          out: "",
          err: "There was no version before this one, so there is no way back.\n",
          code: 65,
        });
        // The way there and back can be gone once more.
        assert.strictEqual((yield* run(["migrate"], env, next)).code, 0);
        assert.strictEqual((yield* run(["rollback", "--yes"], env, next)).code, 0);
        assert.deepStrictEqual(yield* names(env), ["Grace"]);
      }),
    patience,
  );

  it.effect(
    "does not let a plugin go that is still in use, nor what customers have at it",
    () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const plugin = yield* files.makeTempDirectoryScoped();
        yield* write(plugin, nameShop);
        const here = yield* release("1.0.0");
        const without = yield* installedBy(here);
        const env = { ...without, WSCTL_PLUGINS: plugin };
        assert.include((yield* run(["serve"], env, here)).err, "name-shop/names");
        assert.strictEqual((yield* run(["migrate"], env, here)).code, 0);
        yield* meddle(
          env,
          (sql) => sql`insert into settings (key, value) values ('registrar:names', '{"enabled":true,"sealed":""}')`,
        );
        yield* meddle(env, (sql) => sql`insert into ways (gateway, position) values ('till', 1)`);
        const ways = meddle(env, (sql) => sql`select gateway from ways`);
        const lost =
          "Plugins are gone, and what is kept of their modules would be lost for good:\n" +
          "  the payment provider till of name-shop (settings of how customers see it: 1)\n" +
          "Install them again, or have this forgotten: wsctl migrate --forget till\n";

        assert.deepStrictEqual(yield* run(["migrate"], without, here), {
          out: "",
          err:
            "Plugins are gone whose modules are still needed:\n" +
            "  the registrar names of name-shop (it is switched on)\n" +
            "Install them again. Then move what needs these modules elsewhere and switch them off, before you remove them.\n" +
            lost +
            "Everything is as it was.\n",
          code: 78,
        });
        assert.include((yield* run(["serve"], without, here)).err, "name-shop/names");

        yield* meddle(env, (sql) => sql`delete from settings where key = 'registrar:names'`);
        assert.deepStrictEqual(yield* run(["migrate"], without, here), {
          out: "",
          err: `${lost}Everything is as it was.\n`,
          code: 78,
        });
        assert.deepStrictEqual(yield* run(["migrate", "--forget", "stripe"], without, here), {
          out: "",
          err:
            "Nothing can be forgotten of stripe: only what is kept of modules whose plugins are gone.\n" +
            lost +
            "Everything is as it was.\n",
          code: 78,
        });
        assert.deepStrictEqual(yield* ways, [{ gateway: "till" }]);
        assert.strictEqual((yield* run(["migrate", "--forget", "till"], without, here)).code, 0);
        assert.deepStrictEqual(yield* ways, []);
        assert.deepStrictEqual(
          yield* meddle(
            env,
            (sql) => sql`select actor, activity from activities where activity->>'_tag' = 'RecordDeleted'`,
          ),
          [{ actor: "system", activity: { _tag: "RecordDeleted", record: "gateway", name: "till" } }],
        );
        yield* serving(without, here);
      }),
    patience,
  );

  it.effect(
    "of a plugin is one of its tables too, and leads back in the same way",
    () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const plugin = yield* files.makeTempDirectoryScoped();
        const here = yield* release("1.0.0");
        const without = yield* installedBy(here);
        const env = { ...without, WSCTL_PLUGINS: plugin };
        const columns = Effect.map(
          meddle(
            env,
            (sql) =>
              sql<{
                name: string;
              }>`select column_name as name from information_schema.columns where table_schema = 'guestbook'`,
          ),
          Array.map(Struct.get("name")),
        );

        yield* write(plugin, guestbook);
        assert.include((yield* run(["serve"], env, here)).err, "guestbook/20260101000000_guests");
        const added = yield* run(["migrate"], env, here);
        assert.deepStrictEqual({ err: added.err, code: added.code }, { err: "", code: 0 });
        assert.match(added.out, /^The tables are up to date for wsctl 1\.0\.0\. [^\n]+ goes back to it\.\n$/);
        assert.deepStrictEqual(yield* columns, ["name"]);
        const server = yield* serving(env, here);

        // The next version of the plugin lies where the server has loaded the one before from.
        yield* write(plugin, {
          "drizzle/20260102000000_greetings/migration.sql": "alter table guestbook.guests add column greeting text;",
        });
        assert.strictEqual((yield* run(["migrate"], env, here)).code, 0);
        assert.sameMembers(yield* columns, ["name", "greeting"]);
        assert.strictEqual((yield* Fiber.join(server)).code, 78);
        const [, , last] = yield* versionsOf(env);
        assert.deepStrictEqual(
          yield* meddle(
            env,
            (sql) =>
              sql`select activity from activities where activity->>'_tag' = 'VersionChanged' order by id desc limit 1`,
          ),
          [{ activity: { _tag: "VersionChanged", from: null, to: "1.0.0", backup: last?.backup } }],
        );

        const back = yield* run(["rollback", "--yes"], env, here);
        assert.deepStrictEqual({ err: back.err, code: back.code }, { err: "", code: 0 });
        assert.match(
          back.out,
          /^The data is that of wsctl 1\.0\.0 again, [^\n]+ Start it now with the plugins of then\.\n/,
        );
        assert.deepStrictEqual(yield* columns, ["name"]);
        assert.include((yield* run(["serve"], env, here)).err, "guestbook/20260102000000_greetings");
      }),
    patience,
  );

  it.effect(
    "that fails leaves everything as it was, and the version before running",
    () =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const old = yield* release("1.0.0");
        const next = yield* release("1.1.0", {
          migrations: {
            "29990101000000_nicknames":
              "alter table admins add column nickname text;--> statement-breakpoint\nupdate admins set name = 'Eve';",
            "29990101000001_impossible": "alter table departments add column number int not null;",
          },
        });
        const env = yield* installedBy(old);
        yield* serving(env, old);
        const { code, err, out } = yield* run(["migrate"], env, next);
        assert.strictEqual(
          err,
          'wsctl could not be brought to 1.1.0: column "number" of relation "departments" contains null values\n' +
            "Everything is as it was. The option --log-level debug shows more.\n",
        );
        assert.deepStrictEqual({ code, out }, { code: 70, out: "" });
        yield* isServing(env);
        assert.deepStrictEqual(yield* names(env), ["Ada"]);
        assert.isEmpty(
          yield* meddle(env, (sql) => sql`select from information_schema.columns where column_name = 'nickname'`),
        );
        assert.strictEqual(only(yield* versionsOf(env)).version, "1.0.0");
        assert.isEmpty(yield* files.readDirectory(path.join(env.WSCTL_DATA_DIR, "backups")));
      }),
    patience,
  );
});
