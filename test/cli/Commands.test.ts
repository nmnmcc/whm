/** The program as whoever runs it on a machine sees it: what it says, and the code with which it ends. */
import { NodeServices } from "@effect/platform-node";
import * as NodeSocketServer from "@effect/platform-node/NodeSocketServer";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, Layer, Path, Schema, String, Struct } from "effect";

import { DailyForecast, DailySummary } from "#domain/DailyWork";
import { Examination, Status } from "#domain/Health";
import { ImportReport } from "#domain/Imports";
import * as Variables from "#server/Variables";

import * as TestDatabase from "../support/database.ts";
import { complete, freePort, installed, installedBy, meddle, run } from "../support/program.ts";

const examined = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.toCodecJson(Examination)));
const told = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.toCodecJson(Status)));

const foreseen = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.toCodecJson(DailyForecast)));
const taken = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.toCodecJson(ImportReport)));
const summed = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.toCodecJson(DailySummary)));

/** As if a new version had come whose last migration was not applied yet. */
const behind = Effect.gen(function* () {
  const env = yield* installed;
  const forgotten = yield* meddle(
    env,
    (sql) => sql`delete from drizzle.__drizzle_migrations
      where name = (select max(name) from drizzle.__drizzle_migrations) returning name`,
  );
  const [{ name }] = yield* Schema.decodeUnknownEffect(Schema.Tuple([Schema.Struct({ name: Schema.String })]))(
    forgotten,
  );
  return { env, name };
});

const settled = Layer.merge(NodeServices.layer, TestDatabase.copying);

layer(settled, { timeout: "2 minutes" })("The program", (it) => {
  it.effect("says at once everything that an empty environment lacks", () =>
    Effect.gen(function* () {
      const { code, err, out } = yield* run(["doctor", "--json"], {});
      const { checks } = yield* examined(out);
      const unfit = Array.filter(checks, ({ name, ok }) => name === "VariableUnfit" && !ok);
      assert.deepStrictEqual(
        Array.map(unfit, ({ says }) => String.split(says, " ")[0]),
        ["WSCTL_DATABASE_URL", "WSCTL_SECRET_KEY", "WSCTL_URL", "WSCTL_DATA_DIR"],
      );
      assert.strictEqual(err, "");
      assert.strictEqual(code, 78);

      const forPeople = yield* run(["doctor"], {});
      assert.strictEqual(forPeople.code, 78);
      for (const { ok, says } of checks) assert.include(forPeople.out, `${ok ? "✓" : "✗"} ${says}`);
      const served = yield* run(["serve"], {});
      assert.strictEqual(served.code, 78);
      for (const { ok, says } of checks) if (!ok) assert.include(served.err, says);
    }),
  );

  it.effect("names a variable that cannot be used, but never what is in it", () =>
    Effect.gen(function* () {
      const { err, code } = yield* run(["migrate"], {
        ...(yield* complete),
        WSCTL_DATABASE_URL: "mysql://ada:geheim@localhost/x",
        WSCTL_SECRET_KEY: "geheim",
        WSCTL_PORT: "80a",
      });
      for (const { name } of [Variables.databaseUrl, Variables.secretKeys, Variables.port])
        assert.include(err, `${name} `);
      assert.notInclude(err, "geheim");
      assert.strictEqual(code, 78);
    }),
  );

  it.effect.each(["127.0.0.1", "localhost"])("says in one line that nothing answers at %s", (host) =>
    Effect.gen(function* () {
      const port = yield* freePort;
      const { code, err, out } = yield* run(["migrate"], {
        ...(yield* complete),
        WSCTL_DATABASE_URL: `postgres://ada:geheim@${host}:${port}/wsctl`,
      });
      assert.match(
        err,
        new RegExp(`^The database cannot be used at ${host}:${port} \\(connect ECONNREFUSED [^)]+\\)\\. [^\n]+\n$`),
      );
      assert.notInclude(err, "geheim");
      assert.strictEqual(out, "");
      assert.strictEqual(code, 69);
    }),
  );

  it.effect("says nothing of what is broken to a mail server, which sends it on to strangers", () =>
    Effect.gen(function* () {
      const env = {
        ...(yield* complete),
        WSCTL_DATABASE_URL: `postgres://ada:geheim@127.0.0.1:${yield* freePort}/wsctl`,
      };
      const says = "This message could not be taken in for now.";
      const { code, err, out } = yield* run(["receive"], env);
      assert.deepStrictEqual({ code, said: String.trim(err + out) }, { code: 75, said: says });
      const whole = yield* run(["receive", "--log-level", "debug"], env);
      assert.include(whole.err + whole.out, "ECONNREFUSED");
      assert.notInclude(whole.err + whole.out, "geheim");
    }),
  );

  it.effect("says that nobody is named who may use the database", () =>
    Effect.gen(function* () {
      const { USER: _, ...env } = yield* installed;
      const { code, err } = yield* run(["migrate"], env);
      assert.match(err, /^The database cannot be used at [^\n]+No username[^\n]+ correct WSCTL_DATABASE_URL\.\n$/);
      assert.strictEqual(code, 69);
    }),
  );

  it.effect("knows which command was meant", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* run(["stauts"], {}), {
        out: "",
        err: "There is no command stauts. Did you mean status? See `wsctl --help`.\n",
        code: 64,
      });
      const { code, err } = yield* run(["recover"], {});
      assert.match(err, /^[^\n]*email[^\n]* See `wsctl recover --help`\.\n$/);
      assert.strictEqual(code, 64);
    }),
  );

  it.effect("serves nothing before the tables are up to date, and names what they lack", () =>
    Effect.gen(function* () {
      const { env, name } = yield* behind;
      const served = yield* run(["serve"], env);
      assert.strictEqual(served.err, `The tables are not up to date. Run \`wsctl migrate\`, which applies ${name}.\n`);
      assert.strictEqual(served.code, 78);

      const status = yield* run(["status", "--json"], env);
      const { migrations } = yield* told(status.out);
      assert.deepStrictEqual(migrations.pending, [name]);
      assert.isAbove(migrations.applied, 0);
      assert.strictEqual(status.code, 78);
      assert.include((yield* run(["status"], env)).out, served.err);
      // Whoever only looks brings nothing up to date.
      assert.isEmpty(yield* meddle(env, (sql) => sql`select from drizzle.__drizzle_migrations where name = ${name}`));
    }),
  );

  it.effect("tells how an installation is, to people and to programs alike", () =>
    Effect.gen(function* () {
      const env = { ...(yield* installed), WSCTL_TRUSTED_PROXIES: "" };
      assert.deepStrictEqual(yield* run(["migrate"], env), { out: "", err: "", code: 0 });
      const status = yield* run(["status", "--json"], env);
      assert.strictEqual(status.err, "");
      assert.strictEqual(status.code, 1);
      const found = yield* told(status.out);
      assert("findings" in found);
      assert.isEmpty(found.migrations.pending);
      const names = Array.map(found.findings, Struct.get("_tag"));
      assert.include(names, "ProxyUnknown");
      assert.include(names, "MailsOnlyLogged");

      const { checks } = yield* examined((yield* run(["doctor", "--json"], env)).out);
      const bad = Array.filter(checks, ({ ok }) => !ok);
      assert.deepStrictEqual(Array.map(bad, Struct.get("name")), names);
      const forPeople = yield* run(["status"], env);
      for (const { says } of bad) assert.include(forPeople.out, says);
    }),
  );

  it.effect("ends with a line for a mistake of its own, and shows on request where it was", () =>
    Effect.gen(function* () {
      const env = yield* installed;
      yield* meddle(env, (sql) => sql`alter table admins rename to elsewhere`);
      const plain = yield* run(["recover", "ada@example.com"], env);
      assert.match(plain.err, /^wsctl has made a mistake: [^\n]+ --log-level debug[^\n]+\n$/);
      assert.notInclude(plain.err + plain.out, "node_modules");
      assert.strictEqual(plain.code, 70);
      const whole = yield* run(["recover", "ada@example.com", "--log-level", "debug"], env);
      assert.match(whole.err, /relation "admins" does not exist/);
      assert.match(whole.err, /^ +at .+$/m);
      assert.strictEqual(whole.code, 70);
    }),
  );

  it.effect("ends without a word if whoever runs it leaves at a question", () =>
    Effect.gen(function* () {
      const flags = ["--company", "Ada", "--time-zone", "Europe/Berlin", "--currency", "EUR"];
      const admin = ["--language", "de", "--name", "Ada", "--email", "ada@example.com"];
      const { code, err } = yield* run(["install", ...flags, ...admin], yield* installed);
      assert.deepStrictEqual({ code, err }, { code: 130, err: "" });
    }),
  );

  it.effect("says what was refused", () =>
    Effect.gen(function* () {
      const env = yield* installed;
      assert.deepStrictEqual(yield* run(["recover", "nobody@example.com"], env), {
        out: "",
        err: "No administrator has this address.\n",
        code: 65,
      });
    }),
  );

  it.effect("lets staff in from everywhere again", () =>
    Effect.gen(function* () {
      const env = yield* installed;
      yield* meddle(
        env,
        (sql) => sql`insert into settings (key, value) values ('settings', '{"staffNetworks": ["192.0.2.0/24"]}')
          on conflict (key) do update set value = excluded.value returning key`,
      );
      const { code, err } = yield* run(["unlock"], env);
      assert.deepStrictEqual({ code, err }, { code: 0, err: "" });
      const [{ networks }] = yield* Schema.decodeUnknownEffect(
        Schema.Tuple([Schema.Struct({ networks: Schema.Array(Schema.String) })]),
      )(yield* meddle(env, (sql) => sql`select value -> 'staffNetworks' as networks from settings`));
      assert.deepStrictEqual(networks, []);
    }),
  );

  it.effect("does a task of the daily work, or only tells what there is to do", () =>
    Effect.gen(function* () {
      const env = yield* installed;
      yield* meddle(
        env,
        (sql) => sql`insert into daily_runs (id, day, cause, ordered_at)
          values (uuidv7(), '2020-01-01', 'command', '2020-01-01') returning id`,
      );
      // To look twice makes no difference.
      yield* run(["work", "delete", "--dry-run"], env);
      const looked = yield* run(["work", "delete", "--dry-run", "--json"], env);
      assert.strictEqual(looked.code, 0, looked.err);
      assert.deepStrictEqual((yield* foreseen(looked.out)).due, [{ task: "delete", count: 1, subjects: [] }]);

      const worked = yield* run(["work", "delete", "--json"], env);
      assert.strictEqual(worked.code, 0, worked.err);
      const { counts, run: last } = yield* summed(worked.out);
      assert.deepStrictEqual(
        Array.map(counts, ({ done, failed, task }) => ({ done, failed, task })),
        [{ task: "delete", done: 1, failed: 0 }],
      );
      assert.deepStrictEqual(last.cause, { _tag: "Command" });
      assert.strictEqual((yield* run(["work", "delete", "--dry-run"], env)).out, "Nothing to do now\n");

      // What fails is said in a line, and known to programs by the code.
      yield* meddle(env, (sql) => sql`alter table incoming_mails rename to elsewhere`);
      const failed = yield* run(["work", "delete"], env);
      assert.match(failed.out, /^delete {2}0 done, 1 failed, [^\n]+\n✗ delete: Error in wsctl; [^\n]+\n$/);
      assert.strictEqual(failed.code, 1);

      yield* meddle(
        env,
        (sql) => sql`insert into leases (subject, holder, until)
          values ('daily work', uuidv7(), now() + interval '1 hour') returning subject`,
      );
      const busy = yield* run(["work"], env);
      assert.match(busy.err, /^Already in progress$/m);
      assert.strictEqual(busy.code, 65);
      assert.strictEqual((yield* run(["work", "remindd"], env)).code, 64);
    }),
  );

  it.effect("takes over what another system has from a folder, and says what is refused", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const { join, resolve } = yield* Path.Path;
      const home = yield* files.makeTempDirectoryScoped();
      const [folder, report] = [join(home, "moving"), join(home, "tried")];

      // Writing a sample needs no installation.
      assert.strictEqual((yield* run(["import", "sample", folder], {})).code, 0);
      const again = yield* run(["import", "sample", folder], {});
      assert.match(again.err, /is there already\. Choose another folder\.$/m);
      assert.strictEqual(again.code, 65);

      const early = yield* run(["import", "try", folder], yield* installed);
      assert.match(early.err, /^wsctl is not set up yet\. `wsctl install` does it\.$/m);
      assert.strictEqual(early.code, 78);

      const env = yield* installedBy(resolve("."));
      const tried = yield* run(["import", "try", folder, "--report", report], env);
      assert.include(tried.out, "✗ services.csv:2 product: There is no “Starter” here.");
      assert.include(tried.out, "Nothing was taken over, as something is refused.");
      assert.strictEqual(tried.code, 1, tried.err);
      assert.include(yield* files.readFileString(join(report, "refused", "services.csv")), "problem");
      const { mode } = yield* files.stat(join(report, "report.csv"));
      assert.strictEqual(mode & 0o777, 0o600);

      const customers = join(home, "customers");
      yield* files.makeDirectory(customers);
      yield* Effect.forEach(["customers.csv", "contacts.csv", "import.json"], (name) =>
        files.copyFile(join(folder, name), join(customers, name)),
      );
      const done = yield* run(["import", "run", customers], env);
      assert.include(done.out, "Everything was taken over from old-system.");
      assert.strictEqual(done.code, 0, done.err);
      const twice = yield* run(["import", "run", customers, "--json"], env);
      assert.strictEqual(twice.code, 0, twice.err);
      const { counts, isDone } = yield* taken(twice.out);
      assert.isFalse(isDone);
      assert.deepStrictEqual(
        Array.flatMap(counts, ({ added, kind, known }) => (added + known === 0 ? [] : [[kind, added, known]])),
        [
          ["customers", 0, 1],
          ["contacts", 0, 1],
        ],
      );
    }),
  );

  it.effect("asks another system for its records only over TLS, and with a secret that nobody sees", () =>
    Effect.gen(function* () {
      const plain = yield* run(["import", "whmcs", "moving", "--address=http://billing.example.com"], {});
      assert.include(plain.err, "an address that begins with https://");
      assert.strictEqual(plain.code, 64);
      const silent = yield* run(["import", "whmcs", "moving", "--address=https://billing.example.com"], {});
      assert.match(silent.err, /^Set WSCTL_IMPORT_IDENTIFIER and WSCTL_IMPORT_SECRET to /);
      assert.strictEqual(silent.code, 78);
    }),
  );

  it.effect("says that something else listens where it should", () =>
    Effect.gen(function* () {
      const { address } = yield* NodeSocketServer.make({ port: 0, host: "127.0.0.1" });
      assert(address._tag === "InetAddressV4");
      const { code, err } = yield* run(["serve"], { ...(yield* installed), WSCTL_PORT: `${address.port}` });
      assert.match(err, new RegExp(`^wsctl cannot listen \\([^\n]*EADDRINUSE[^\n]*:${address.port}\\)\\. [^\n]+\n$`));
      assert.strictEqual(code, 69);
    }),
  );
});
