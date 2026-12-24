/** What the first page says is what can be shown. The names of the connections are those of plugins, or no page is made. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import * as Comparison from "#website/Comparison";

layer(NodeServices.layer)("The first page", (it) => {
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
