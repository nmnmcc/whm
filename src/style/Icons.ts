import { Array, Effect, FileSystem, HashSet, Option, pipe, String } from "effect";
/**
 * The font with the icons. The whole of it has some thousands of them and is
 * several megabytes large, so a build keeps those that the pages draw. An icon
 * is drawn by its name, so it is in use if its name stands in the sources.
 */
import * as fontkit from "fontkit";
import subsetFont from "subset-font";

import { at, libraryCode, ownCode } from "./Sources.ts";

/** The whole font. */
export const whole = at("material-symbols/material-symbols-outlined.woff2");

/** Every text in a source that could be the name of an icon. */
const namesIn = (code: string): ReadonlyArray<string> =>
  Array.map(Array.fromIterable(String.matchAll(/["'`]([a-z][a-z0-9_]*)["'`]/g)(code)), ([, name = ""]) => name);

const used = (folders: ReadonlyArray<string>) =>
  Effect.map(Effect.all([ownCode(folders), libraryCode]), (code) =>
    HashSet.fromIterable(Array.flatMap(Array.flatten(code), namesIn)),
  );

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
