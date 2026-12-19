import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, String } from "effect";

import { ProgramRule } from "#domain/Errors";

/** Where rules are only named. */
const naming = ["domain/Errors.ts", "localization/catalogs/"];

layer(NodeServices.layer)("The rules", (it) => {
  it.effect("are each enforced somewhere", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const paths = Array.filter(
        yield* files.readDirectory("src", { recursive: true }),
        (path) => String.endsWith(".ts")(path) && !Array.some(naming, (name) => String.startsWith(name)(path)),
      );
      const sources = yield* Effect.forEach(paths, (path) => files.readFileString(`src/${path}`));
      assert.deepStrictEqual(
        Array.filter(ProgramRule.literals, (rule) => !Array.some(sources, String.includes(`"${rule}"`))),
        [],
      );
    }),
  );
});
