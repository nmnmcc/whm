/** The pages of the manual that are written by hand: the files in `docs`. */
import { Array, Effect, FileSystem, Order, Path, Schema, String } from "effect";

import { islands } from "./Comparison.ts";
import type { Page } from "./Page.ts";
import { read } from "./Reading.ts";

const Front = Schema.Struct({
  title: Schema.NonEmptyString,
  description: Schema.NonEmptyString,
  order: Schema.FiniteFromString,
});

const pathOf = (file: string): string => (file === "index.md" ? "docs/" : `docs/${String.replace(/\.md$/, "")(file)}/`);

export const guides = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = Array.filter(yield* fs.readDirectory("docs"), String.endsWith(".md"));
  const found = yield* Effect.forEach(files, (name) =>
    Effect.gen(function* () {
      const file = path.join("docs", name);
      const { order, ...guide } = yield* read(file, yield* fs.readFileString(file), Front, islands);
      return { order, page: { part: "guides", group: null, file, path: pathOf(name), ...guide } satisfies Page };
    }),
  );
  return Array.map(
    Array.sortWith(found, ({ order }) => order, Order.Number),
    ({ page }): Page => page,
  );
});
