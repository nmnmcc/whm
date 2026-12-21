/**
 * The fonts for the documents of the demo. A browser has to load what it
 * prints with, so that each font is cut down to the characters in common use:
 * those of the character sets of China, Taiwan, Japan and Korea from before
 * Unicode.
 */
import { Array, Effect, FileSystem, Path, Result, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { find } from "#server/documents/Fonts";

import { fontFiles } from "./Press.ts";

/** A character set from before Unicode, which has what is in common use, and from where its second bytes count. */
interface Encoding {
  readonly name: string;
  readonly from: number;
}

const encodings: ReadonlyArray<Encoding> = [
  { name: "gb2312", from: 0xa1 },
  { name: "big5", from: 0x40 },
  { name: "euc-jp", from: 0xa1 },
  { name: "euc-kr", from: 0xa1 },
];

export class NotCut extends Schema.TaggedError<NotCut, { readonly brand: unique symbol }>()("NotCut", {
  file: Schema.String,
  code: Schema.Int,
}) {}

/** The characters that a character set has in two bytes each. */
const charactersOf = ({ from, name }: Encoding): string => {
  const decoder = new TextDecoder(name, { fatal: true });
  const decoded = Array.flatMap(Array.range(0xa1, 0xf9), (first) =>
    Array.map(Array.range(from, 0xfe), (second) =>
      Result.getOrElse(
        Result.try({ try: () => decoder.decode(Uint8Array.of(first, second)), catch: () => undefined }),
        () => "",
      ),
    ),
  );
  return Array.join(decoded, "");
};

/** Cuts the fonts of this machine, and puts them into a directory. */
export const cut = Effect.fn("Typefaces.cut")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const { base, eastAsian } = yield* find;
  const temporary = yield* fs.makeTempDirectoryScoped();
  yield* fs.makeDirectory(path.join(directory, "fonts"), { recursive: true });

  const subset = Effect.fnUntraced(function* (from: string, file: string, options: ReadonlyArray<string>) {
    // Nothing is set vertically, and paper needs no hints for pixels.
    const always = ["--layout-features=", "--no-hinting", `--output-file=${path.join(directory, file)}`];
    const command = ChildProcess.make("hb-subset", [from, ...always, ...options]);
    const code = yield* spawner.exitCode(command);
    if (code !== 0) return yield* new NotCut({ file, code });
    return undefined;
  });
  yield* subset(base, fontFiles.base, ["--unicodes=*", "--layout-features=*", "--variations=wght=400,wdth=100"]);
  const text = path.join(temporary, "characters");
  const characters = Array.dedupe(Array.flatMap(encodings, (encoding) => Array.fromIterable(charactersOf(encoding))));
  yield* fs.writeFileString(text, Array.join(characters, ""));
  // The first font of the collection, which documents print with as well.
  yield* subset(eastAsian, fontFiles.eastAsian, ["--face-index=0", `--text-file=${text}`]);
}, Effect.scoped);
