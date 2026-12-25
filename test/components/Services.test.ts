/** What pages ask the server for, and what they have it do. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, identity, Record, String } from "effect";

const root = `${import.meta.dirname}/../../src`;

layer(NodeServices.layer)("A service", (test) => {
  test.effect("has a name of its own, as one of two with the same name would answer for the other", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const sources = yield* Effect.forEach(
        Array.filter(yield* files.readDirectory(root, { recursive: true }), String.endsWith(".ts")),
        (file) => files.readFileString(`${root}/${file}`),
      );
      const names = Array.flatMap(sources, (source) =>
        Array.map(Array.fromIterable(String.matchAll(/>\(\)\(\s*"([^"]+)"/gu)(source)), ([, name]) => name ?? ""),
      );
      assert.isAbove(names.length, 1000);
      assert.deepStrictEqual(Record.keys(Record.filter(Array.groupBy(names, identity), (same) => same.length > 1)), []);
    }),
  );
});
