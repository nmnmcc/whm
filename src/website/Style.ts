/** Puts the style of the site together with that of wsctl, from which it takes its colours and its parts. */
import { Effect, Path } from "effect";
import { build } from "vite";

import { browsers, material } from "#style/Bundling";

export const style = Effect.fn("Style.style")(function* (directory: string) {
  const path = yield* Path.Path;
  const input = yield* path.fromFileUrl(new URL("./website.css", import.meta.url));
  yield* Effect.promise(() =>
    build({
      configFile: false,
      plugins: [material],
      // Its files stand beside it, and the site may be below any path.
      base: "./",
      publicDir: false,
      logLevel: "error",
      build: {
        outDir: directory,
        emptyOutDir: false,
        target: browsers,
        rolldownOptions: { input, output: { assetFileNames: "[name][extname]" } },
      },
    }),
  );
});
