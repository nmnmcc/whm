/** Code in the manual is coloured by its kinds of words, however long it is. */
import { assert, it } from "@effect/vitest";
import { Array, Effect, Option, String } from "effect";

import * as Colours from "#website/Colours";
import * as Sheet from "#website/Sheet";

const pageWith = (code: string) =>
  Effect.gen(function* () {
    const paint = yield* Colours.paint;
    return yield* Sheet.render({
      path: "docs/code/",
      language: "en",
      title: "Code",
      description: "Code",
      styles: [],
      fonts: [],
      view: (h) => paint(h, Option.some("ts"), code),
    });
  });

it.effect("The signature of a module is shown, also when it is very long", () =>
  Effect.gen(function* () {
    const lines = 40_000;
    const page = yield* pageWith(Array.join(Array.replicate("a: 1;", lines), "\n"));
    assert.strictEqual(String.split("\n")(page).length, lines);
  }),
);
