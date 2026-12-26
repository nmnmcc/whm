/**
 * Draws the first page of a document as a picture, letter by letter as the file has it: with the outlines of the same
 * fonts, so that it looks the same wherever it is seen.
 */
import {
  Array,
  Cache,
  Effect,
  HashMap,
  MutableHashMap,
  MutableRef,
  Number,
  Option,
  Predicate,
  Record,
  String,
} from "effect";
import { create, type Font as Typeface } from "fontkit";

import type { PagePicture } from "#domain/Documents";

import type { Canvas, Element } from "./Canvas.ts";
import type { Font, Library } from "./Fonts.ts";
import { drawSheet } from "./Layout.ts";
import type { Printable } from "./Sheet.ts";

/** Nobody has a picture read to them. */
const unread: Element = {
  add: () => unread,
  draw: (drawing) => {
    drawing();
  },
};

/** Nothing stays on it. */
const blank: Canvas = {
  begin: () => unread,
  addPage: () => undefined,
  decorate: (_, drawing) => {
    drawing();
  },
  widthOf: () => 0,
  write: () => undefined,
  rule: () => undefined,
  picture: () => undefined,
};

/** The fonts that a document needs: those in which its words are measured, whatever that comes to. */
const fontsFor = ({ sheets: [sheet], stationery }: Printable, library: Library): ReadonlyArray<Font> => {
  const used = MutableHashMap.empty<string, Font>();
  const canvas: Canvas = {
    ...blank,
    widthOf: (_, font) => {
      MutableHashMap.set(used, font.name, font);
      return 0;
    },
  };
  drawSheet(canvas, sheet, stationery, library);
  return Array.fromIterable(MutableHashMap.values(used));
};

type Mark = PagePicture["marks"][number];

/** The words of a text with the space behind each, as the file has them laid out one by one. */
const wordsIn = String.split(/(?<=[ \t])/u);

const pictureOf = (
  { sheets: [sheet], stationery }: Printable,
  library: Library,
  faces: HashMap.HashMap<string, Typeface>,
): PagePicture => {
  const page = MutableRef.make({ number: 0, width: 0, height: 0 });
  const logo = MutableRef.make<PagePicture["logo"]>(null);
  const marks = MutableRef.make<ReadonlyArray<Mark>>([]);
  const isFirst = () => MutableRef.get(page).number === 1;
  const mark = (added: Mark) => {
    if (isFirst()) MutableRef.update(marks, Array.append(added));
  };
  const faceOf = ({ name }: Font) => HashMap.getUnsafe(faces, name);
  const canvas: Canvas = {
    ...blank,
    addPage: (size) => {
      MutableRef.update(page, ({ number, ...first }) =>
        number === 0 ? { ...size, number: 1 } : { ...first, number: number + 1 },
      );
    },
    widthOf: (text, font, size) => {
      const face = faceOf(font);
      const widths = Array.map(wordsIn(text), (word) => face.layout(word).advanceWidth);
      return (Number.sumAll(widths) * size) / face.unitsPerEm;
    },
    write: (text, { color, font, outline, size }, x, base) => {
      if (!isFirst()) return;
      const face = faceOf(font);
      const scale = size / face.unitsPerEm;
      const letters = Array.flatMap(wordsIn(text), (word) => {
        const { glyphs, positions } = face.layout(word);
        return Array.zip(glyphs, positions);
      });
      const [, drawn] = Array.mapAccum(letters, x, (pen, [{ path }, { xAdvance, xOffset, yOffset }]) => [
        pen + xAdvance * scale,
        path.transform(scale, 0, 0, -scale, pen + xOffset * scale, base - yOffset * scale).toSVG(),
      ]);
      mark({ color, stroke: outline, outlines: Array.join(drawn, "") });
    },
    rule: ({ color, width }, x, until, y) => {
      mark({ color, stroke: width, outlines: `M${x} ${y}H${until}` });
    },
    picture: (_, x, y, width, height) => {
      if (isFirst()) MutableRef.set(logo, { x, y, width, height });
    },
  };
  drawSheet(canvas, sheet, stationery, library);
  const { height, width } = MutableRef.get(page);
  // What looks alike is one mark, as nothing stands on something else.
  const alike = Array.groupBy(MutableRef.get(marks), ({ color, stroke }) => `${color} ${stroke}`);
  return {
    width,
    height,
    logo: MutableRef.get(logo),
    marks: Array.map(Record.values(alike), (all) => ({
      ...all[0],
      outlines: Array.join(
        Array.map(all, ({ outlines }) => outlines),
        "",
      ),
    })),
  };
};

const isTypeface = (found: ReturnType<typeof create>): found is Typeface => Predicate.hasProperty(found, "layout");

/** What draws documents. It keeps the fonts that were opened, which takes longer than to draw with them. */
export const drawing = Effect.fnUntraced(function* (read: (font: Font) => Effect.Effect<Uint8Array>) {
  const opened = yield* Cache.make({
    // More than there are.
    capacity: 100,
    lookup: (font: Font) =>
      Effect.map(read(font), (bytes) =>
        Option.getOrThrow(Option.liftPredicate(create(bytes, font.face ?? null), isTypeface)),
      ),
  });
  return Effect.fnUntraced(function* (printable: Printable, library: Library) {
    const faces = yield* Effect.forEach(fontsFor(printable, library), (font) =>
      Effect.map(Cache.get(opened, font), (face) => [font.name, face] as const),
    );
    return pictureOf(printable, library, HashMap.fromIterable(faces));
  });
});
