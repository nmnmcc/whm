import { Array, Effect, FileSystem, HashSet, Option, Path, pipe, String } from "effect";
/**
 * The font with the icons. The whole of it has some thousands of them and is
 * several megabytes large, so a build keeps those that the pages draw. An icon
 * is drawn by its name, so it is in use if its name stands in the sources.
 */
import * as fontkit from "fontkit";
import subsetFont from "subset-font";

const at = (specifier: string) =>
  Effect.flatMap(Path.Path, (path) => Effect.orDie(path.fromFileUrl(new URL(import.meta.resolve(specifier)))));

/** The whole font. */
export const whole = at("material-symbols/material-symbols-outlined.woff2");

/** Where pages and their parts come from: the folders of whm that a bundle draws, and those of the library. */
const sources = Effect.fnUntraced(function* (folders: ReadonlyArray<string>) {
  const path = yield* Path.Path;
  const own = yield* Effect.orDie(path.fromFileUrl(new URL("..", import.meta.url)));
  const library = path.dirname(yield* at("@nmnmcc/material"));
  return [
    ...Array.map(folders, (name) => path.join(own, name)),
    ...Array.map(["components", "adaptive", "extended"], (name) => path.join(library, name)),
  ];
});

const isCode = (file: string): boolean => /\.(ts|js)$/.test(file) && !String.endsWith(".d.ts")(file);

/** Every text in a source that could be the name of an icon. */
const namesIn = (code: string): ReadonlyArray<string> =>
  Array.map(Array.fromIterable(String.matchAll(/["'`]([a-z][a-z0-9_]*)["'`]/g)(code)), ([, name = ""]) => name);

const used = Effect.fnUntraced(function* (folders: ReadonlyArray<string>) {
  const files = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const names = yield* Effect.forEach(yield* sources(folders), (directory) =>
    Effect.flatMap(files.readDirectory(directory, { recursive: true }), (found) =>
      Effect.forEach(
        Array.filter(found, isCode),
        (file) => Effect.map(files.readFileString(path.join(directory, file)), namesIn),
        { concurrency: 32 },
      ),
    ),
  );
  return HashSet.fromIterable(Array.flatten(Array.flatten(names)));
});

/** The font with the icons that some folders use. A name becomes an icon as a ligature of its letters, which stay. */
export const subset = Effect.fnUntraced(function* (folders: ReadonlyArray<string>) {
  const files = yield* FileSystem.FileSystem;
  const font = yield* files.readFile(yield* whole);
  const read = fontkit.create(font);
  const characters = new Map(
    "characterSet" in read ? Array.map(read.characterSet, (point) => [read.glyphForCodePoint(point).id, point]) : [],
  );
  const iconOf = (name: string): Option.Option<string> => {
    const [glyph, ...others] = "layout" in read ? read.layout(name).glyphs : [];
    return glyph === undefined || Array.isReadonlyArrayNonEmpty(others) || name.length === 1
      ? Option.none()
      : Option.map(Option.fromUndefinedOr(characters.get(glyph.id)), (point) => globalThis.String.fromCodePoint(point));
  };
  const icons = pipe(yield* used(folders), Array.fromIterable, Array.map(iconOf), Array.getSomes);
  return yield* Effect.promise(() =>
    subsetFont(font, `${Array.join(icons, "")}abcdefghijklmnopqrstuvwxyz0123456789_`, {
      targetFormat: "woff2",
      noLayoutClosure: true,
      variationAxes: { wght: 400, GRAD: 0, opsz: 24 },
    }),
  );
});
