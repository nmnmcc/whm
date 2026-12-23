/** What every bundle with pages of wsctl needs to know. */
import * as zlib from "node:zlib";

import { Array, Effect, Predicate, Record, Result } from "effect";
import type { Plugin } from "vite";

/**
 * The browsers that the pages are made for: Baseline 2025, all that every browser could do at the end of that year. What
 * came later may only make a page nicer. A build writes its scripts and styles for them, but adds no function that a
 * browser lacks.
 */
export const browsers = ["chrome141", "edge141", "firefox145", "safari26.2", "ios26.2"];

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
