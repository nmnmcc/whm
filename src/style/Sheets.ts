/**
 * The styles of the library. It has one sheet for each component and one that
 * imports them all, of which the pages use half. So a build takes those of the
 * components that its pages import, and of the components within those.
 */
import { Array, Effect, FileSystem, HashSet, Path, pipe, type PlatformError, String } from "effect";

import { at, library, ownCode } from "./Sources.ts";

/** The sheet that imports all others, in the order in which they have to come. */
export const whole = at("@nmnmcc/material/styles.css");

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

/** The same sheet without those that nothing needs. */
export const needed = Effect.fnUntraced(function* (folders: ReadonlyArray<string>) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const sheet = yield* whole;
  const components = path.join(yield* library, "components");
  const parts = HashSet.map(yield* reached(folders), path.dirname);
  const isNeeded = (file: string) =>
    !String.startsWith(`${components}${path.sep}`)(file) || HashSet.has(parts, path.dirname(file));
  return pipe(
    importsIn(yield* files.readFileString(sheet), /@import "([^"]*)"/g),
    Array.map((name) => path.join(path.dirname(sheet), name)),
    Array.filter(isNeeded),
    Array.map((file) => `@import "${file}";`),
    Array.join("\n"),
  );
});
