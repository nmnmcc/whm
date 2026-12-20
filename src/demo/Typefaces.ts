/**
 * The fonts for the documents of the demo. A browser has to load what it
 * prints with, so that each font is cut down to the characters in common use
 * where it is read.
 */
import { Array, Effect, FileSystem, Path, Result, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { find, Han } from "#server/documents/Fonts";

import { fontFiles } from "./Press.ts";

/** A character set from before Unicode, which has what is in common use, and from where its second bytes count. */
interface Encoding {
  readonly name: string;
  readonly from: number;
}

/** Which font of the collection it is, and the character set of that place. */
const places: Readonly<Record<Han, { readonly face: number; readonly encoding: Encoding }>> = {
  jp: { face: 0, encoding: { name: "euc-jp", from: 0xa1 } },
  kr: { face: 1, encoding: { name: "euc-kr", from: 0xa1 } },
  sc: { face: 2, encoding: { name: "gb2312", from: 0xa1 } },
  tc: { face: 3, encoding: { name: "big5", from: 0x40 } },
  hk: { face: 4, encoding: { name: "big5", from: 0x40 } },
};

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
  yield* Effect.forEach(Han.literals, (han) =>
    Effect.gen(function* () {
      const { encoding, face } = places[han];
      const text = path.join(temporary, han);
      yield* fs.writeFileString(text, charactersOf(encoding));
      yield* subset(eastAsian, fontFiles.eastAsian(han), [`--face-index=${face}`, `--text-file=${text}`]);
    }),
  );
}, Effect.scoped);
