/** What the first page says is what can be shown. The names of the connections are those of plugins, or no page is made. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, String } from "effect";

import * as Comparison from "#website/Comparison";
import { rehearsal } from "#website/Landing";

import { run } from "../support/program.ts";

layer(NodeServices.layer)("The first page", (it) => {
  it.effect("shows a command that wsctl understands", () =>
    Effect.gen(function* () {
      const folder = yield* FileSystem.FileSystem.use((files) => files.makeTempDirectoryScoped());
      const [program, ...args] = String.split(rehearsal, " ");
      assert.strictEqual(program, "wsctl");
      const { code } = yield* run(
        Array.map(args, (arg) => (arg === "moving" ? folder : arg)),
        {},
      );
      // It only lacks an installation. What is wrong with a command itself ends it with 64.
      assert.strictEqual(code, 78);
    }),
  );

  it.effect("is not made once the figures say that others are nearly as fast", () =>
    Effect.gen(function* () {
      const results = yield* Comparison.latest;
      const found = yield* Comparison.race(results);
      assert.sameMembers(
        Array.map(found, ({ side }) => side),
        ["wsctl", "paymenter", "fossbilling"],
      );
      const improved = Array.map(results.measurements, (each) =>
        each.side === "paymenter" ? { ...each, perSecond: 2 * each.perSecond } : each,
      );
      assert.instanceOf(
        yield* Effect.flip(Comparison.race({ ...results, measurements: improved })),
        Comparison.Disproved,
      );
      assert.instanceOf(yield* Effect.flip(Comparison.race({ ...results, measurements: [] })), Comparison.Disproved);
    }),
  );
});
