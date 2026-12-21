/** The plugins of the installation as staff see them, and what those that are gone left. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Struct } from "effect";

import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { operation } from "#server/Operation";
import * as Plugins from "#server/Plugins";

import * as World from "../support/world.ts";

const pluginNamed = (name: string) =>
  Effect.map(Plugins.list, ({ plugins }) =>
    Option.getOrUndefined(Array.findFirst(plugins, (one) => one.name === name)),
  );

/** What a plugin that is no longer installed left: the settings of its payment provider, and a record of its own. */
const leftByWorldpay = operation(
  Writer.use((writer) =>
    Effect.andThen(
      writer.insert(tables.settings).values({ key: "gateway:worldpay", value: { enabled: true, sealed: "" } }),
      writer.insert(tables.pluginRecords).values({ plugin: "worldpay", key: "token", value: "{}" }),
    ),
  ),
);

layer(World.layer, { buildPerTest: true })("Plugins", (test) => {
  test.effect("are listed in their order with what each brings, and are on until staff switch one off", () =>
    Effect.gen(function* () {
      const { plugins, remains } = yield* Plugins.list;
      assert.deepStrictEqual(Array.map(plugins, Struct.get("name")), [
        "bank-transfer",
        "stripe",
        "paypal",
        "gocardless",
        "mollie",
        "authorize-net",
        "vies",
        "hmrc",
      ]);
      assert.deepStrictEqual(remains, []);
      const stripe = yield* pluginNamed("stripe");
      World.isWith(stripe, { source: "bundled", origin: "@nmnmcc/wsctl-stripe", enabled: true, problems: [] });
      assert.deepStrictEqual(
        Array.map(stripe?.modules ?? [], ({ failedAt, kind, label, name }) => ({
          name,
          kind,
          label: label.en,
          failedAt,
        })),
        [{ name: "stripe", kind: "gateway", label: "Stripe", failedAt: null }],
      );

      yield* Plugins.switchTo("vies", false);
      World.isWith(yield* pluginNamed("vies"), { enabled: false });
      World.isWith(yield* Effect.flip(Plugins.switchTo("worldpay", false)), { _tag: "NotFound" });
    }),
  );

  test.effect("show what one that is gone left, until staff forget it", () =>
    Effect.gen(function* () {
      yield* leftByWorldpay;
      const remains = Effect.map(Plugins.list, Struct.get("remains"));
      assert.sameDeepMembers(yield* remains, [
        { kind: "gateway", name: "worldpay" },
        { kind: "plugin", name: "worldpay" },
      ]);
      yield* Plugins.forget({ kind: "gateway", name: "worldpay" });
      assert.deepStrictEqual(yield* remains, [{ kind: "plugin", name: "worldpay" }]);
      yield* Plugins.forget({ kind: "plugin", name: "worldpay" });
      assert.deepStrictEqual(yield* remains, []);
      // Stripe is still there, and so has left nothing behind.
      World.isWith(yield* Effect.flip(Plugins.forget({ kind: "gateway", name: "stripe" })), { _tag: "NotFound" });
    }),
  );
});
