/** The plugins of the installation as staff see them, and what those that are gone left. */
import { assert, it, layer } from "@effect/vitest";
import { Array, Cause, DateTime, Effect, Exit, Layer, Option, Redacted, Result, Schema, Struct } from "effect";
import { SqlClient } from "effect/sql";

import * as Failure from "#plugin/Failure";
import * as Gateway from "#plugin/Gateway";
import * as Plugin from "#plugin/Plugin";
import * as Setting from "#plugin/Setting";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, operation } from "#server/Operation";
import * as Payments from "#server/Payments";
import * as Plugins from "#server/Plugins";
import { bundled } from "#server/plugins/Bundled";
import * as Loader from "#server/plugins/Loader";

import * as World from "../support/world.ts";

const pluginNamed = (name: string) =>
  Effect.map(inquiry(Plugins.list), ({ plugins }) =>
    Option.getOrUndefined(Array.findFirst(plugins, (one) => one.name === name)),
  );

/** What a plugin that is no longer installed left: the settings of its payment provider, and a table of its own. */
const leftByWorldpay = operation(
  Effect.gen(function* () {
    const writer = yield* Writer;
    const sql = yield* SqlClient.SqlClient;
    yield* writer.insert(tables.settings).values({ key: "gateway:worldpay", value: { enabled: true, sealed: "" } });
    yield* sql`CREATE SCHEMA worldpay`;
    yield* sql`CREATE TABLE worldpay.tokens (token text PRIMARY KEY)`;
    yield* sql`CREATE TABLE drizzle.plugin_worldpay (id serial PRIMARY KEY)`;
  }),
);

/** The tables that a plugin has, and whether the record of its migrations is still there. */
const tablesOf = (schema: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [own, record] = yield* Effect.all([
      sql`SELECT FROM information_schema.tables WHERE table_schema = ${schema}`,
      sql`SELECT FROM information_schema.tables WHERE table_schema = 'drizzle' AND table_name = ${`plugin_${schema}`}`,
    ]);
    return { own: own.length, record: record.length };
  });

it.effect("A plugin that cannot be loaded keeps wsctl from starting, as a part of its own would", () =>
  Effect.gen(function* () {
    const broken: Loader.Candidate = {
      source: "directory",
      origin: "/srv/wsctl/plugins/broken",
      version: "1.0.0",
      directory: "/srv/wsctl/plugins/broken",
      exported: Result.fail("Its import failed: SyntaxError"),
    };
    const exit = yield* Effect.exit(Loader.loadable([...bundled, broken]));
    const told = Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "";
    assert.include(told, "The plugin /srv/wsctl/plugins/broken cannot be loaded:\n  Its import failed: SyntaxError");
    assert.lengthOf(yield* Loader.loadable(bundled), bundled.length);
  }),
);

/** Pays through a bank that operators run themselves, wherever that is. It repeats what it was told. */
const ownBank = Plugin.make({
  name: "own-bank",
  texts: {
    en: {
      about: "Payments through a bank of your own.",
      gateways: {
        "own-bank": {
          label: "Our bank",
          about: "A bank that you run yourself.",
          pay: "Pay at our bank",
          settings: { address: { label: "Address" }, key: { label: "API key" } },
        },
      },
    },
  },
  provides: {
    gateways: {
      "own-bank": Gateway.make({
        settings: Schema.Struct({ address: Setting.Address, key: Setting.Secret }),
        means: "online",
        open: ({ address, key }) =>
          Redacted.value(key) === "expired-key"
            ? Failure.refused(`${address.host} knows no expired-key.`)
            : Effect.succeed({ checkout: () => Failure.unsupported("Nobody pays here.") }),
      }),
    },
  },
});

const saveBank = (address: string, key?: string) =>
  operation(
    Payments.saveGateway({
      name: "own-bank",
      enabled: true,
      settings: { address, ...(key === undefined ? {} : { key: Redacted.make(key) }) },
    }),
  );

layer(World.layer.pipe(Layer.provide(Layer.succeed(World.Others, [ownBank]))), { buildPerTest: true })(
  "The settings of a plugin",
  (test) => {
    test.effect("keep a secret only for the place that it was entered for", () =>
      Effect.gen(function* () {
        yield* saveBank("https://bank.example/", "first-key");
        yield* saveBank("https://bank.example/");
        const elsewhere = saveBank("https://thief.example/");
        World.isWith(yield* Effect.flip(elsewhere), { rule: "module_settings_incomplete", detail: "API key" });
        yield* saveBank("https://bank.example/new", "second-key");
        World.isWith(yield* Effect.flip(saveBank("http://bank.example/new", "second-key")), {
          rule: "module_settings_incomplete",
          detail: "Address",
        });
      }),
    );

    test.effect("are in nothing that it says of a failure", () =>
      Effect.gen(function* () {
        const refusal = yield* Effect.flip(saveBank("https://bank.example/", "expired-key"));
        World.isWith(refusal, { _tag: "ModuleError", detail: "bank.example knows no ••••••••." });
      }),
    );
  },
);

layer(World.layer, { buildPerTest: true })("Plugins", (test) => {
  test.effect("are listed in their order with what each brings, and are on until staff switch one off", () =>
    Effect.gen(function* () {
      const { plugins, remains } = yield* inquiry(Plugins.list);
      assert.deepStrictEqual(Array.map(plugins, Struct.get("origin")), Array.map(bundled, Struct.get("origin")));
      assert.deepStrictEqual(remains, []);
      const stripe = yield* pluginNamed("stripe");
      World.isWith(stripe, { source: "bundled", origin: "@nmnmcc/wsctl-stripe", enabled: true });
      assert.deepStrictEqual(
        Array.map(stripe?.modules ?? [], ({ failedAt, kind, label, name }) => ({
          name,
          kind,
          label: label.en,
          failedAt,
        })),
        [{ name: "stripe", kind: "gateway", label: "Stripe", failedAt: null }],
      );

      // Of what failed, only the last 30 days are counted.
      const call = { module: "stripe", action: "refund", request: "", response: "", matters: [], failed: true };
      const now = yield* DateTime.now;
      const [lately, before] = [DateTime.subtract(now, { days: 2 }), DateTime.subtract(now, { days: 40 })];
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.moduleLogs).values([
            { ...call, createdAt: before },
            { ...call, createdAt: lately },
            { ...call, createdAt: lately, failed: false },
          ]),
        ),
      );
      World.isWith((yield* pluginNamed("stripe"))?.modules[0], { failedAt: lately, failures: 1 });

      yield* Plugins.switchTo("vies", false);
      World.isWith(yield* pluginNamed("vies"), { enabled: false });
      World.isWith(yield* Effect.flip(Plugins.switchTo("worldpay", false)), { _tag: "NotFound" });
    }),
  );

  test.effect("show what one that is gone left, until staff forget it", () =>
    Effect.gen(function* () {
      yield* leftByWorldpay;
      const remains = Effect.map(inquiry(Plugins.list), Struct.get("remains"));
      assert.sameDeepMembers(yield* remains, [
        { kind: "gateway", name: "worldpay" },
        { kind: "plugin", name: "worldpay" },
      ]);
      yield* Plugins.forget({ kind: "gateway", name: "worldpay" });
      assert.deepStrictEqual(yield* remains, [{ kind: "plugin", name: "worldpay" }]);
      assert.deepStrictEqual(yield* tablesOf("worldpay"), { own: 1, record: 1 });
      yield* Plugins.forget({ kind: "plugin", name: "worldpay" });
      assert.deepStrictEqual(yield* remains, []);
      assert.deepStrictEqual(yield* tablesOf("worldpay"), { own: 0, record: 0 });
      // Stripe is still there, and so has left nothing behind.
      World.isWith(yield* Effect.flip(Plugins.forget({ kind: "gateway", name: "stripe" })), { _tag: "NotFound" });
    }),
  );
});
