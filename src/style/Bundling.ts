/** What every bundle with pages of wsctl needs to know. */
import * as zlib from "node:zlib";

import { NodeServices } from "@effect/platform-node";
import { Array, Effect, FileSystem, Path, Predicate, Record, Result } from "effect";
import type { Plugin } from "vite";

import * as Icons from "./Icons.ts";
import * as Sheets from "./Sheets.ts";

/** The first versions that have all that the pages use. A build for older ones would undo `light-dark()`. */
export const browsers = ["chrome123", "edge123", "firefox128", "safari17.5", "ios17.5"];

/** The icons and the styles of the library that some folders use, as files. */
const kept = Effect.fnUntraced(function* (folders: ReadonlyArray<string>) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* files.makeTempDirectory({ prefix: "wsctl-material-" });
  const font = path.join(directory, "icons.woff2");
  const sheet = path.join(directory, "material.css");
  const extended = path.join(directory, "extended.css");
  const sheets = yield* Sheets.needed(folders);
  yield* files.writeFile(font, yield* Icons.subset(folders));
  yield* files.writeFileString(sheet, sheets.material);
  yield* files.writeFileString(extended, sheets.extended);
  return { font, sheet, extended };
});

const everything = Effect.all({ font: Icons.whole, sheet: Sheets.whole, extended: Sheets.wholeExtended });

/**
 * Gives the styles what the code in some folders needs of the library:
 * `#icons`, `#material` and `#extended`. While wsctl is developed, it is all of it.
 */
export const material = (...folders: ReadonlyArray<string>): Plugin => ({
  name: "wsctl:material",
  config: (_, { command }) =>
    (command === "serve" ? everything : kept(folders)).pipe(
      Effect.map(({ extended, font, sheet }) => ({
        resolve: { alias: { "#icons": font, "#material": sheet, "#extended": extended } },
      })),
      Effect.provide(NodeServices.layer),
      Effect.runPromise,
    ),
});

const brotli = (text: string) =>
  Effect.callback<Uint8Array, Error>((resume) => {
    zlib.brotliCompress(text, (error, smaller) => {
      resume(error === null ? Effect.succeed(smaller) : Effect.fail(error));
    });
  });

/** Adds each script and each style sheet once more below `br`, as small as they get. That takes too long for an answer. */
export const smaller: Plugin = {
  name: "wsctl:smaller",
  generateBundle: {
    order: "post",
    handler(_, bundle) {
      const texts = Array.filterMap(Record.toEntries(bundle), ([name, file]) => {
        const text = file.type === "chunk" ? file.code : file.source;
        return Predicate.isString(text) && /\.(js|css)$/.test(name) ? Result.succeed({ name, text }) : Result.failVoid;
      });
      return Effect.forEach(
        texts,
        ({ name, text }) =>
          Effect.map(brotli(text), (source) => this.emitFile({ type: "asset", fileName: `br/${name}`, source })),
        {
          concurrency: "unbounded",
          discard: true,
        },
      ).pipe(Effect.runPromise);
    },
  },
};
