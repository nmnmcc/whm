/** What every bundle with pages of whm needs to know. */
import { NodeServices } from "@effect/platform-node";
import { Effect, FileSystem, Path } from "effect";
import type { Plugin } from "vite";

import * as Icons from "./Icons.ts";

/** The first versions that have all that the pages use. A build for older ones would undo `light-dark()`. */
export const browsers = ["chrome123", "edge123", "firefox128", "safari17.5", "ios17.5"];

const kept = Effect.gen(function* () {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* files.makeTempDirectory({ prefix: "whm-icons-" });
  const file = path.join(directory, "icons.woff2");
  yield* files.writeFile(file, yield* Icons.subset);
  return file;
});

/** Gives the styles the font with the icons, as `#icons`. While whm is developed, every icon is at hand. */
export const icons: Plugin = {
  name: "whm:icons",
  config: (_, { command }) =>
    (command === "serve" ? Icons.whole : kept).pipe(
      Effect.map((file) => ({ resolve: { alias: { "#icons": file } } })),
      Effect.provide(NodeServices.layer),
      Effect.runPromise,
    ),
};
