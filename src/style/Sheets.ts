/**
 * The styles of the library. It has one sheet for each component and one that
 * imports them all, of which the pages use half. So a build takes those of the
 * components that its pages import, and of the components within those.
 */
import { Array, Effect, FileSystem, HashSet, Path, pipe, type PlatformError, String } from "effect";

import { at, library, ownCode } from "./Sources.ts";

/** The sheet that imports all others, in the order in which they have to come. */
export const whole = at("@nmnmcc/material/styles.css");

/** The same for the extended components, which come after the others. Each of its sheets is for a family, such as the charts. */
export const wholeExtended = at("@nmnmcc/material/extended/styles.css");

const importsIn = (code: string, what: RegExp): ReadonlyArray<string> =>
  Array.map(Array.fromIterable(String.matchAll(what)(code)), ([, name = ""]) => name);

/** The files of the library that some folders import, and all that those import. */
const reached = Effect.fnUntraced(function* (folders: ReadonlyArray<string>) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const follow = (
    seen: HashSet.HashSet<string>,
    next: ReadonlyArray<string>,
  ): Effect.Effect<HashSet.HashSet<string>, PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const fresh = Array.filter(next, (file) => !HashSet.has(seen, file));
      if (Array.isReadonlyArrayEmpty(fresh)) return seen;
      const found = yield* Effect.forEach(
        fresh,
        (file) =>
          Effect.map(files.readFileString(file), (code) =>
            Array.map(importsIn(code, /from "(\.[^"]*\.js)"/g), (name) => path.join(path.dirname(file), name)),
          ),
        { concurrency: 32 },
      );
      return yield* follow(HashSet.union(seen, HashSet.fromIterable(fresh)), Array.dedupe(Array.flatten(found)));
    });
  const named = Array.flatMap(yield* ownCode(folders), (code) => importsIn(code, /from "(@nmnmcc\/material\/[^"]*)"/g));
  return yield* follow(HashSet.empty(), yield* Effect.forEach(Array.dedupe(named), at));
});

/** Both sheets without those that nothing needs. */
export const needed = Effect.fnUntraced(function* (folders: ReadonlyArray<string>) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const components = path.join(yield* library, "components");
  const used = yield* reached(folders);
  const parts = HashSet.map(used, path.dirname);
  const names = HashSet.map(used, (file) => path.basename(file, ".js"));
  /** The sheets that one imports, as far as they are needed. */
  const kept = (sheet: string, isNeeded: (file: string) => boolean) =>
    Effect.map(files.readFileString(sheet), (code) =>
      pipe(
        importsIn(code, /@import "([^"]*)"/g),
        Array.map((name) => path.join(path.dirname(sheet), name)),
        Array.filter(isNeeded),
        Array.map((file) => `@import "${file}";`),
        Array.join("\n"),
      ),
    );
  // A family is named like its components: `data-table.css` is for `DataTable`, and `chart.css` for every chart.
  const family = (file: string) =>
    pipe(path.basename(file, ".css"), String.split("-"), Array.map(String.capitalize), Array.join(""));
  return {
    material: yield* kept(
      yield* whole,
      (file) => !String.startsWith(`${components}${path.sep}`)(file) || HashSet.has(parts, path.dirname(file)),
    ),
    extended: yield* kept(yield* wholeExtended, (file) =>
      HashSet.some(names, (name) => String.endsWith(family(file))(name)),
    ),
  };
});
