/**
 * Makes the scripts of the demo: its page with the thread for the world, the service worker, and the pages of wsctl in
 * it.
 */
import { gzipSync } from "node:zlib";

import { Effect, Path, Record, String } from "effect";
import { build, type InlineConfig, type Plugin } from "vite";

import { browsers, material } from "#style/Bundling";

const made = (config: InlineConfig) =>
  Effect.promise(() => build({ configFile: false, publicDir: false, base: "./", logLevel: "error", ...config }));

/** Packs the files of PostgreSQL, which the thread unpacks: hosts for files do so only with the kinds that they know. */
const packed = (): Plugin => ({
  name: "wsctl:packed",
  generateBundle: (_, files) => {
    for (const file of Record.values(files)) {
      if (file.type === "asset" && String.endsWith(".data")(file.fileName)) file.source = gzipSync(file.source);
    }
  },
});

export const bundle = Effect.fn("Bundle.bundle")(function* (directory: string) {
  const path = yield* Path.Path;
  const root = yield* path.fromFileUrl(new URL("./", import.meta.url));

  yield* made({
    root,
    plugins: [material("demo")],
    // A browser has no files, from which the server reads what it knows of countries.
    resolve: { alias: [{ find: /^\.\/Countries\.ts$/, replacement: path.join(root, "Countries.ts") }] },
    // The server renders every page. Their parts would be asked for one after the other, each over the network.
    worker: { format: "es", plugins: () => [packed()], rolldownOptions: { output: { codeSplitting: false } } },
    build: { outDir: directory, emptyOutDir: false, target: browsers, chunkSizeWarningLimit: 4000 },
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
