/** What a browser would silently leave out of the style sheets. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, String } from "effect";

/** A size of text comes with its line, so it says something only where both are expected: in the `font` shorthand. */
const whole = /^font: (?:400|700) var\(--size-\d+\) var\(--(?:face|mono)\);$/u;

layer(NodeServices.layer)("The sizes of text", (it) => {
  it.effect("are only used whole", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const sheets = Array.filter(yield* files.readDirectory("src/style"), String.endsWith(".css"));
      const misused = yield* Effect.forEach(sheets, (sheet) =>
        Effect.map(files.readFileString(`src/style/${sheet}`), (text) =>
          Array.filter(
            Array.map(String.split(text, "\n"), String.trim),
            (line) => String.includes("var(--size-")(line) && !whole.test(line),
          ),
        ),
      );
      assert.deepStrictEqual(Array.flatten(misused), []);
    }),
  );
});
