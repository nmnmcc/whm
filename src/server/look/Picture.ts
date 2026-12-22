/**
 * Finds out what a file is from what is in it. Nothing is believed that its
 * name says, and a drawing that could do something is none.
 */
import { Array, Effect, Match, Number, Option, pipe, Record, Stream, String } from "effect";
import { Xml } from "effect/encoding";

import { Refused } from "#domain/Errors";
import type { LookFile } from "#domain/Look";

import { refuse } from "../Ledger.ts";

type Found = Pick<LookFile, "height" | "type" | "width">;

const beginsWith = (bytes: Uint8Array, signature: ReadonlyArray<number>): boolean =>
  Array.every(signature, (byte, index) => bytes[index] === byte);

const viewOf = ({ buffer, byteLength, byteOffset }: Uint8Array) => new DataView(buffer, byteOffset, byteLength);

/** The packed pixels of a PNG, which may be divided among several of its parts. */
const packedIn = (bytes: Uint8Array): ReadonlyArray<Uint8Array> => {
  const view = viewOf(bytes);
  return Array.unfold(8, (at) => {
    if (at + 12 > bytes.length) return Option.none();
    const end = at + 8 + view.getUint32(at);
    const isPacked = new TextDecoder("latin1").decode(bytes.subarray(at + 4, at + 8)) === "IDAT";
    return Option.some([isPacked ? bytes.subarray(at + 8, end) : new Uint8Array(), end + 4]);
  });
};

/** How many values each kind of PNG has for a pixel. */
const channels: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** Where the passes of an interlaced PNG begin and how far their pixels are apart, across and down. */
const interlaced = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
] as const;

/** A small file can say that it is enormous. Nobody needs more pixels for a logo. */
const mostPixels = 4096 * 4096;

/**
 * A PNG is unpacked to see that all of it is there. Where a damaged one was
 * found only when a document is printed, there would be no documents any more.
 */
const png = Effect.fnUntraced(function* (bytes: Uint8Array) {
  const isPng = beginsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) && bytes.length > 33;
  if (!isPng) return Option.none<Found>();
  const view = viewOf(bytes);
  const [width, height] = [view.getUint32(16), view.getUint32(20)];
  const bits = view.getUint8(24) * (channels[view.getUint8(25)] ?? 0);
  if (width * height === 0 || width * height > mostPixels || bits === 0) return yield* refuse("picture_unreadable");
  const passes = view.getUint8(28) === 1 ? interlaced : ([[0, 0, 1, 1]] as const);
  const expected = Number.sumAll(
    Array.map(passes, ([left, top, across, down]) => {
      const columns = Math.ceil((width - left) / across);
      const rows = Math.ceil((height - top) / down);
      // Each row begins with a byte that says how it was packed.
      return columns > 0 && rows > 0 ? rows * (1 + Math.ceil((columns * bits) / 8)) : 0;
    }),
  );
  const unreadable = new Refused({ rule: "picture_unreadable" });
  const size = yield* Stream.fromReadableStream({
    evaluate: () =>
      new Blob(Array.map(packedIn(bytes), (part) => Uint8Array.from(part)))
        .stream()
        .pipeThrough(new DecompressionStream("deflate")),
    onError: () => unreadable,
  }).pipe(
    Stream.limitBytes(expected, () => Stream.fail(unreadable)),
    Stream.runFold(
      () => 0,
      (sum, { length }) => sum + length,
    ),
  );
  return size === expected ? Option.some<Found>({ type: "png", width, height }) : yield* unreadable;
});

/** Frames of a JPEG that say how large it is. The others between them are tables of other kinds. */
const isFrame = (marker: number): boolean =>
  Number.between(marker, { minimum: 0xc0, maximum: 0xcf }) && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

/** A JPEG is a row of segments, each with its length in front. */
const jpeg = (bytes: Uint8Array): Option.Option<Found> => {
  if (!beginsWith(bytes, [0xff, 0xd8, 0xff])) return Option.none();
  const view = viewOf(bytes);
  for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff; at += 2 + view.getUint16(at + 2)) {
    if (isFrame(view.getUint8(at + 1))) {
      return Option.some({ type: "jpeg", width: view.getUint16(at + 7), height: view.getUint16(at + 5) });
    }
  }
  return Option.none();
};

const woff2 = (bytes: Uint8Array): Option.Option<Found> =>
  beginsWith(bytes, [0x77, 0x4f, 0x46, 0x32]) ? Option.some({ type: "woff2", width: 0, height: 0 }) : Option.none();

const drawing = "http://www.w3.org/2000/svg";

/**
 * What a drawing is made of. Whatever else there may be in one, such as a script or a part of a page, is turned down.
 */
const elements = [
  "circle",
  "clipPath",
  "defs",
  "desc",
  "ellipse",
  "feBlend",
  "feColorMatrix",
  "feComponentTransfer",
  "feComposite",
  "feDropShadow",
  "feFlood",
  "feFuncA",
  "feFuncB",
  "feFuncG",
  "feFuncR",
  "feGaussianBlur",
  "feMerge",
  "feMergeNode",
  "feMorphology",
  "feOffset",
  "filter",
  "g",
  "image",
  "line",
  "linearGradient",
  "marker",
  "mask",
  "metadata",
  "path",
  "pattern",
  "polygon",
  "polyline",
  "radialGradient",
  "rect",
  "stop",
  "style",
  "svg",
  "symbol",
  "text",
  "textPath",
  "title",
  "tspan",
  "use",
];

/** Where drawing programs write down what they need themselves. Browsers do nothing with it. */
const notes = [
  "http://creativecommons.org/ns#",
  "http://purl.org/dc/elements/1.1/",
  "http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd",
  "http://www.inkscape.org/namespaces/inkscape",
  "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
];

/**
 * Nothing is fetched for a drawing. It refers to parts of itself, and to pictures that are in it. In a style, a
 * backslash writes any letter in another way.
 */
const leadsAway = (text: string): boolean =>
  /@import|expression\s*\(|\\/i.test(text) ||
  Array.some(
    Array.fromIterable(String.matchAll(/url\(\s*["']?\s*([^"')\s]*)/gi)(text)),
    ([, to = ""]) => !String.startsWith("#")(to),
  );

const isHarmless = (name: string, value: string): boolean =>
  !/^on/i.test(name) &&
  !leadsAway(value) &&
  (!/(^|:)(href|src)$/i.test(name) || /^\s*(#|data:image\/(png|jpeg);base64,)/i.test(value));

const isPartOfDrawing = ({ attributes, localName = "", namespace = "" }: Xml.StartElement): boolean =>
  Array.contains(notes, namespace) ||
  (namespace === drawing &&
    Array.contains(elements, localName) &&
    Record.every(attributes, (value, name) => isHarmless(name, value)));

const isSafe = (event: Xml.Event): boolean =>
  Match.valueTags(event, {
    Declaration: () => true,
    Doctype: () => true,
    Comment: () => true,
    EndElement: () => true,
    StartElement: isPartOfDrawing,
    Text: () => true,
    ProcessingInstruction: () => false,
  });

const lengthIn = (text: string | undefined): Option.Option<number> =>
  pipe(
    Option.fromUndefinedOr(text),
    Option.flatMap(String.match(/^\s*([\d.]+)(px)?\s*$/)),
    Option.flatMap(([, digits]) => Number.parse(digits ?? "")),
    Option.filter((length) => length > 0),
  );

/** How large a drawing is. Only the proportions matter, as it can be shown in any size. */
const sizeOf = ({ attributes: { height, viewBox, width } }: Xml.StartElement) => {
  const own = Option.all({ width: lengthIn(width), height: lengthIn(height) });
  const [, , across, down] = String.split(/[\s,]+/)(String.trim(viewBox ?? ""));
  return Option.orElse(Option.all({ width: lengthIn(across), height: lengthIn(down) }), () => own);
};

const svg = Effect.fnUntraced(function* (bytes: Uint8Array) {
  const events = yield* Stream.make(new TextDecoder().decode(bytes)).pipe(
    Stream.pipeThroughChannel(Xml.decodeString({ namespaces: "strict", maxDepth: 200 })),
    Stream.runCollect,
    Effect.catchTag("XmlError", () => refuse("picture_unreadable")),
  );
  const root = Array.findFirst(events, (event): event is Xml.StartElement => event._tag === "StartElement");
  const size = Option.flatMap(
    Option.filter(root, ({ localName, namespace }) => localName === "svg" && namespace === drawing),
    sizeOf,
  );
  if (Option.isNone(size)) return yield* refuse("picture_unreadable");
  // It may be within a style, which a comment divides into several parts.
  const written = Array.map(events, (event) => (event._tag === "Text" ? event.text : ""));
  if (!Array.every(events, isSafe) || leadsAway(Array.join(written, ""))) return yield* refuse("picture_unsafe");
  return { type: "svg", ...size.value } satisfies Found;
});

/** Says what a file is, unless wsctl has no use for it. */
export const recognise = Effect.fn("Picture.recognise")(function* (bytes: Uint8Array) {
  const found = Option.firstSomeOf([yield* png(bytes), jpeg(bytes), woff2(bytes)]);
  return Option.isSome(found) ? found.value : yield* svg(bytes);
});
