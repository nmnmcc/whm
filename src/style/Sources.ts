/** The code of the pages and of the library, in which a build looks for what it needs of icons and styles. */
import { Array, Effect, FileSystem, Path, String } from "effect";

/** The file that an import leads to. */
export const at = (specifier: string) =>
  Effect.flatMap(Path.Path, (path) => Effect.orDie(path.fromFileUrl(new URL(import.meta.resolve(specifier)))));

const isCode = (file: string): boolean => /\.(ts|js)$/.test(file) && !String.endsWith(".d.ts")(file);

const codeIn = (directory: string, names: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const found = yield* Effect.forEach(names, (name) =>
      Effect.map(
        files.readDirectory(path.join(directory, name), { recursive: true }),
        Array.map((file) => path.join(directory, name, file)),
      ),
    );
    return yield* Effect.forEach(Array.filter(Array.flatten(found), isCode), (file) => files.readFileString(file), {
      concurrency: 32,
    });
  });

/** The folder of the library. */
export const library = Effect.gen(function* () {
  const path = yield* Path.Path;
  return path.dirname(yield* at("@nmnmcc/material"));
});

/** The texts in some folders of wsctl, such as `components`. */
export const ownCode = Effect.fnUntraced(function* (folders: ReadonlyArray<string>) {
  const path = yield* Path.Path;
  const own = yield* Effect.orDie(path.fromFileUrl(new URL("..", import.meta.url)));
  return yield* codeIn(own, folders);
});

/** The texts of all components of the library. */
export const libraryCode = Effect.flatMap(library, (directory) =>
  codeIn(directory, ["components", "adaptive", "extended"]),
);
