/**
 * The fonts of documents, which the machine provides. Noto Sans has the
 * letters of most languages, Noto Sans CJK those of East Asia, and the rest of
 * the family those of every other script. An installation without the first two
 * does not start: a name that it cannot print may come with any registration.
 */
import { Array, Config, Effect, FileSystem, Option, Order, Path, pipe, Schema, String } from "effect";

import type { CountryCode } from "#domain/Text";

/** Where the fonts are. */
export const Fonts = Schema.Struct({
  base: Schema.String,
  eastAsian: Schema.String,
  others: Schema.Array(Schema.String),
});
export type Fonts = typeof Fonts.Type;

export class FontsMissing extends Schema.TaggedError<FontsMissing, { readonly brand: unique symbol }>()(
  "FontsMissing",
  { directory: Schema.String, font: Schema.String },
) {
  override get message() {
    return (
      `Invoices cannot be printed without the font ${this.font}, which is not in ${this.directory}. ` +
      "Install Noto Sans and Noto Sans CJK (on Debian the packages fonts-noto-core and fonts-noto-cjk), " +
      "or name the directory that has them in WSCTL_FONTS."
    );
  }
}

/** The upright fonts of ordinary weight, under the names that distributions give them. */
const base = /^NotoSans(-Regular)?(\[[\w,]+\])?\.[ot]tf$/;
const other = /^Noto(Sans|Emoji)([A-Z]\w*)?(-Regular)?(\[[\w,]+\])?\.[ot]tf$/;
/** Only the edition with a file for each weight can be embedded, not the one with variable weights. */
const eastAsian = /^NotoSansCJK-Regular\.ttc$/;

/** Looks for the fonts in the directory that `WSCTL_FONTS` names, and in those below it. */
export const find = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* Config.String("WSCTL_FONTS").pipe(Config.withDefault("/usr/share/fonts"));
  const found = yield* Effect.orElseSucceed(fs.readDirectory(directory, { recursive: true }), () => []);
  const files = Array.map(Array.sort(found, Order.String), (file) => ({
    name: path.basename(file),
    path: path.join(directory, file),
  }));
  const named = (pattern: RegExp) =>
    pipe(
      files,
      Array.filter(({ name }) => pattern.test(name)),
      Array.map((file) => file.path),
    );
  const needed = (pattern: RegExp, font: string) =>
    Effect.mapError(Effect.fromOption(Array.head(named(pattern))), () => new FontsMissing({ directory, font }));
  return Fonts.make({
    base: yield* needed(base, "NotoSans-Regular.ttf"),
    eastAsian: yield* needed(eastAsian, "NotoSansCJK-Regular.ttc"),
    others: named(other),
  });
});

/**
 * How Han characters are drawn. The same character has another shape in each
 * of these places, and readers notice one that is not theirs.
 */
export const Han = Schema.Literals(["sc", "tc", "hk", "jp", "kr"]);
export type Han = typeof Han.Type;

const regional: Readonly<Record<string, Han>> = {
  CN: "sc",
  HK: "hk",
  JP: "jp",
  KR: "kr",
  MO: "hk",
  SG: "sc",
  TW: "tc",
};

/** The shapes that characters have in a country, if it has any of its own. */
export const hanOf = (country: CountryCode | null): Han | undefined =>
  country === null ? undefined : regional[country];

/** A font, under the name that a document knows it by. */
export interface Font {
  readonly name: string;
  /** Its path, or the font itself where there are no files. */
  readonly source: string | Uint8Array;
  /** Which font of a collection it is, or which weight of a font that has several. */
  readonly face?: string;
  readonly has: (character: string) => boolean;
}

/** The fonts for a text, the preferred one first. */
export interface Library {
  readonly base: Font;
  readonly eastAsian: (han: Han) => Font;
  readonly others: ReadonlyArray<Font>;
}

const decoder = new TextDecoder("latin1");

/** Where the rows of a table begin. */
const rows = (count: number, start: number, size: number) => Array.makeBy(count, (index) => start + index * size);

/** Where a font has a table of data, if it has that table. The fonts of a collection are like the first one. */
const tableOf = (bytes: Uint8Array, name: string): Option.Option<DataView> => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tagAt = (offset: number) => decoder.decode(bytes.subarray(offset, offset + 4));
  const font = tagAt(0) === "ttcf" ? view.getUint32(12) : 0;
  return Option.map(
    Array.findFirst(rows(view.getUint16(font + 4), font + 12, 16), (row) => tagAt(row) === name),
    (row) => {
      const start = view.getUint32(row + 8);
      return new DataView(bytes.buffer, bytes.byteOffset + start, bytes.byteLength - start);
    },
  );
};

/** The code points that a font has characters for, as its `cmap` table lists them. */
const codesOf = (table: DataView): ReadonlyArray<number> => {
  const encodings = Array.map(rows(table.getUint16(2), 4, 8), (row) => table.getUint32(row + 4));
  return Array.flatMap(Array.dedupe(encodings), (encoding) => {
    const format = table.getUint16(encoding);
    if (format === 12) {
      return Array.flatMap(rows(table.getUint32(encoding + 12), encoding + 16, 12), (group) =>
        Array.range(table.getUint32(group), table.getUint32(group + 4)),
      );
    }
    if (format === 4) {
      const segments = table.getUint16(encoding + 6);
      return Array.flatMap(rows(segments / 2, encoding + 14, 2), (end) =>
        Array.range(table.getUint16(end + segments + 2), table.getUint16(end)),
      );
    }
    return [];
  });
};

/** What a file says of its font: which characters it has, and which of its weights is the ordinary one. */
export const traitsOf = (bytes: Uint8Array): Pick<Font, "face" | "has"> => {
  const codes = new Set(Option.match(tableOf(bytes, "cmap"), { onNone: () => [], onSome: codesOf }));
  return {
    has: (character) => Option.exists(String.codePointAt(0)(character), (code) => codes.has(code)),
    // A font of variable weight begins with any of them, some with the thinnest.
    ...(Option.isSome(tableOf(bytes, "fvar")) ? { face: "Regular" } : {}),
  };
};

/** Finds out which characters the fonts have. */
export const read = Effect.fn("Fonts.read")(function* (fonts: Fonts) {
  const fs = yield* FileSystem.FileSystem;
  const open = (path: string) =>
    Effect.map(fs.readFile(path), (bytes) => ({ name: path, source: path, ...traitsOf(bytes) }) satisfies Font);
  const eastAsianFont = yield* open(fonts.eastAsian);
  return {
    base: yield* open(fonts.base),
    eastAsian: (han) => ({ ...eastAsianFont, name: han, face: `NotoSansCJK${han}-Regular` }),
    others: yield* Effect.forEach(fonts.others, open, { concurrency: 8 }),
  } satisfies Library;
});
