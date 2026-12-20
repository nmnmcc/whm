/**
 * Puts the style of the site together with that of wsctl, from which it takes its colours and its parts, and its one
 * script.
 */
import { Array, Effect, HashSet, Path, pipe, String } from "effect";
import { build, type CSSOptions } from "vite";

import { browsers, material } from "#style/Bundling";

type Visitor = NonNullable<NonNullable<CSSOptions["lightningcss"]>["visitor"]>;

/** The names of all classes in some pages. */
export const classesOf = (pages: ReadonlyArray<string>): HashSet.HashSet<string> =>
  pipe(
    pages,
    Array.flatMap((html) => Array.fromIterable(String.matchAll(/\sclass="([^"]*)"/g)(html))),
    Array.flatMap(([, names = ""]) => String.split(" ")(names)),
    HashSet.fromIterable,
  );

/** The search draws itself in the browser. */
const isOfSearch = String.startsWith("pf-");

/** Leaves out the rules for classes that are nowhere. The library has a style for every control, and the site needs few of them. */
const only = (classes: HashSet.HashSet<string>): Visitor => ({
  Rule: {
    style: ({ value }) =>
      Array.some(value.selectors, (selector) =>
        Array.every(
          selector,
          (part) => part.type !== "class" || HashSet.has(classes, part.name) || isOfSearch(part.name),
        ),
      )
        ? undefined
        : [],
  },
});

export const style = Effect.fn("Style.style")(function* (directory: string, classes: HashSet.HashSet<string>) {
  const path = yield* Path.Path;
  const here = yield* path.fromFileUrl(new URL("./", import.meta.url));
  yield* Effect.promise(() =>
    build({
      configFile: false,
      plugins: [material("website")],
      // Its files stand beside it, and the site may be below any path.
      base: "./",
      publicDir: false,
      logLevel: "error",
      css: { transformer: "lightningcss", lightningcss: { visitor: only(classes) } },
      build: {
        outDir: directory,
        emptyOutDir: false,
        target: browsers,
        rolldownOptions: {
          input: Array.map(["website.css", "copy.ts"], (name) => path.join(here, name)),
          output: { assetFileNames: "[name][extname]", entryFileNames: "[name].js" },
        },
      },
    }),
  );
});
