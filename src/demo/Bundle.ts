/** Makes the scripts of the demo: its page with the thread for the world, the service worker, and the pages of whm in it. */
import { Effect, Path } from "effect";
import { build, type InlineConfig } from "vite";

import { browsers, icons } from "#style/Bundling";

const made = (config: InlineConfig) =>
  Effect.promise(() => build({ configFile: false, publicDir: false, base: "./", logLevel: "error", ...config }));

export const bundle = Effect.fn("Bundle.bundle")(function* (directory: string) {
  const path = yield* Path.Path;
  const root = yield* path.fromFileUrl(new URL("./", import.meta.url));

  yield* made({
    root,
    plugins: [icons("components", "demo")],
    // A browser has no files, from which the server reads what it knows of countries.
    resolve: { alias: [{ find: /^\.\/Countries\.ts$/, replacement: path.join(root, "Countries.ts") }] },
    worker: { format: "es" },
    build: { outDir: directory, emptyOutDir: true, target: browsers, chunkSizeWarningLimit: 4000 },
  });
  // A service worker rules over what lies below it, so that it is beside the page. Not every browser takes a module.
  yield* made({
    root,
    build: {
      outDir: directory,
      emptyOutDir: false,
      target: browsers,
      rolldownOptions: {
        input: path.join(root, "relay.ts"),
        output: { format: "iife", entryFileNames: "relay.js" },
      },
    },
  });
  // The same files as those of any installation. Some hosts leave out what begins with a dot.
  yield* Effect.promise(() =>
    build({ logLevel: "error", build: { outDir: path.join(directory, "client"), manifest: "manifest.json" } }),
  );
});
