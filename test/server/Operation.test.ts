/** What every operation begins with. */
import { assert, layer } from "@effect/vitest";
import { Effect } from "effect";

import { office, operation } from "#server/Operation";
import * as Settings from "#server/Settings";

import * as World from "../support/world.ts";

layer(World.layer, { buildPerTest: true })("The rules of the operator", (test) => {
  test.effect("are decoded once for as long as they stay the same", () =>
    Effect.gen(function* () {
      const { settings } = yield* office;
      assert.strictEqual((yield* office).settings, settings);
      yield* operation(Settings.change((before) => ({ ...before, dailyHour: before.dailyHour + 1 })));
      assert.deepStrictEqual((yield* office).settings, { ...settings, dailyHour: settings.dailyHour + 1 });
    }),
  );
});
