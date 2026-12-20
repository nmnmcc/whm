/** What every bundle with pages of whm needs to know. */
import { NodeServices } from "@effect/platform-node";
import { Effect, FileSystem, Path } from "effect";
import type { Plugin } from "vite";

import * as Icons from "./Icons.ts";
import * as Sheets from "./Sheets.ts";

/** The first versions that have all that the pages use. A build for older ones would undo `light-dark()`. */
export const browsers = ["chrome123", "edge123", "firefox128", "safari17.5", "ios17.5"];

/** The icons and the styles of the library that some folders use, as files. */
const kept = Effect.fnUntraced(function* (folders: ReadonlyArray<string>) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* files.makeTempDirectory({ prefix: "whm-material-" });
  const font = path.join(directory, "icons.woff2");
  const sheet = path.join(directory, "material.css");
  yield* files.writeFile(font, yield* Icons.subset(folders));
  yield* files.writeFileString(sheet, yield* Sheets.needed(folders));
  return { font, sheet };
});

const everything = Effect.all({ font: Icons.whole, sheet: Sheets.whole });

/**
 * Gives the styles what the code in some folders needs of the library:
 * `#icons` and `#material`. While whm is developed, it is all of it.
 */
export const material = (...folders: ReadonlyArray<string>): Plugin => ({
  name: "whm:material",
  config: (_, { command }) =>
    (command === "serve" ? everything : kept(folders)).pipe(
      Effect.map(({ font, sheet }) => ({ resolve: { alias: { "#icons": font, "#material": sheet } } })),
      Effect.provide(NodeServices.layer),
      Effect.runPromise,
    ),
});
