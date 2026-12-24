/** The scene of the first page shows what its words say. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Number, Record } from "effect";

import { Language } from "#domain/Language";
import * as Comparison from "#website/Comparison";
import { connectionsIn } from "#website/Connections";
import { blocksOf } from "#website/scene/Formations";
import { arrivedAt, customers, stillAt } from "#website/scene/Way";

/** A block has eight numbers. The fourth is its speed along a road, and the last one its tone. */
const blocksIn = (formation: Float32Array) => Array.chunksOf(Array.fromIterable(formation), 8);

const sizes = ["large", "small"] as const;

/** Each number as a part of all of them. */
const parts = (all: ReadonlyArray<number>) => Array.map(all, (each) => Number.round(each / Number.sumAll(all), 4));

layer(NodeServices.layer)("The scene", (it) => {
  it.effect("goes along the roads as fast as was measured", () =>
    Effect.gen(function* () {
      const speeds = Array.map(yield* Comparison.race(yield* Comparison.latest), ({ value }) => value);
      for (const size of sizes) {
        const blocks = blocksIn(blocksOf(size, { modules: 28, speeds }).formation("roads"));
        // One road after the other, and what stands at the end has no use.
        const driven = Array.take(Array.dedupe(Array.map(blocks, ([, , , speed = 0]) => -speed)), speeds.length);
        assert.deepStrictEqual(parts(driven), parts(speeds));
      }
    }),
  );

  it.effect("has a whole module for each connection, also when there are more of them", () =>
    Effect.gen(function* () {
      const found = yield* Effect.forEach(Language.literals, connectionsIn);
      const counts = Array.map(found, (connections) => Array.flatten(Record.values(connections)).length);
      // The page looks the same in each language.
      assert.lengthOf(Array.dedupe(counts), 1);
      for (const size of sizes) {
        for (const modules of [...Array.take(counts, 1), 40, 60]) {
          const { count, formation, groups } = blocksOf(size, { modules, speeds: [] });
          assert.isAbove(groups, modules);
          const docked = blocksIn(formation("docked"));
          assert.lengthOf(docked, count);
          assert.isTrue(Array.every(Array.flatten(docked), globalThis.Number.isFinite));
        }
      }
    }),
  );

  it.effect("has room for every customer that the page counts, and shows all of them to whoever wants no motion", () =>
    Effect.sync(() => {
      const city = blocksIn(blocksOf("large", { modules: 28, speeds: [] }).formation("city"));
      assert.lengthOf(
        Array.filter(city, ([, , , , , height = 0]) => height > 0),
        customers,
      );
      const screen = 5;
      assert.strictEqual(arrivedAt(screen), 0);
      assert.strictEqual(arrivedAt(screen + stillAt[screen]), customers);
    }),
  );
});
