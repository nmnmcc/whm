/** What a browser would silently leave out of the style sheets, or find in none of them. */
import { NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Effect, FileSystem, HashSet, pipe, String } from "effect";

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

/** The arguments of a call that gives an element its classes, what is only compared in them, and the texts. */
const given = /\.class\(((?:[^()]|\([^()]*\))*)\)/gu;
const compared = /[!=]== "[^"]*"/gu;
const texts = /"([^"]*)"/gu;

const firsts = (pattern: RegExp) => (text: string) =>
  Array.map(Array.fromIterable(String.matchAll(pattern)(text)), ([, first = ""]) => first);

layer(NodeServices.layer)("The classes of elements", (it) => {
  it.effect("all have a style", () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const all = yield* files.readDirectory("src", { recursive: true });
      const read = (ending: string) =>
        Effect.forEach(Array.filter(all, String.endsWith(ending)), (file) => files.readFileString(`src/${file}`));
      const styled = pipe(yield* read(".css"), Array.flatMap(firsts(/\.([a-z][\w-]*)/gu)), HashSet.fromIterable);
      const used = pipe(
        yield* read(".ts"),
        Array.flatMap(firsts(given)),
        Array.map(String.replaceAll(compared, "")),
        Array.flatMap(firsts(texts)),
        Array.flatMap(String.split(" ")),
        Array.filter(String.isNonEmpty),
        Array.dedupe,
      );
      assert.isNotEmpty(used);
      assert.deepStrictEqual(
        Array.filter(used, (name) => !HashSet.has(styled, name)),
        [],
      );
    }),
  );
});
