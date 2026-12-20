/** Puts the style of the site together with that of whm, from which it takes its colours and its parts. */
import { Effect, Path } from "effect";
import { build } from "vite";

export const style = Effect.fn("Style.style")(function* (directory: string) {
  const path = yield* Path.Path;
  const input = yield* path.fromFileUrl(new URL("./website.css", import.meta.url));
  yield* Effect.promise(() =>
    build({
      configFile: false,
      publicDir: false,
      logLevel: "error",
      build: {
        outDir: directory,
        emptyOutDir: false,
        target: "baseline-widely-available",
        rolldownOptions: { input, output: { assetFileNames: "[name][extname]" } },
      },
    }),
  );
});
