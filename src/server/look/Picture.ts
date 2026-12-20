/**
 * Finds out what a file is from what is in it. Nothing is believed that its
 * name says, and a drawing that could do something is none.
 */
import { Array, Effect, Match, Number, Option, pipe, Record, Stream, String } from "effect";
import { Xml } from "effect/encoding";

import type { LookFile } from "#domain/Look";

import { refuse } from "../Ledger.ts";

type Found = Pick<LookFile, "height" | "type" | "width">;

const beginsWith = (bytes: Uint8Array, signature: ReadonlyArray<number>): boolean =>
  Array.every(signature, (byte, index) => bytes[index] === byte);

const viewOf = ({ buffer, byteLength, byteOffset }: Uint8Array) => new DataView(buffer, byteOffset, byteLength);

const png = (bytes: Uint8Array): Option.Option<Found> => {
  if (!beginsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) || bytes.length < 24) return Option.none();
  const view = viewOf(bytes);
  return Option.some({ type: "png", width: view.getUint32(16), height: view.getUint32(20) });
};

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

/** What a drawing is made of. Whatever else there may be in one, such as a script or a part of a page, is turned down. */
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

/** Nothing is fetched for a drawing. It refers to parts of itself, and to pictures that are in it. */
const leadsAway = (text: string): boolean =>
  /@import|expression\s*\(/i.test(text) ||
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
    // It may be within a style.
    Text: ({ text }) => !leadsAway(text),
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
  if (!Array.every(events, isSafe)) return yield* refuse("picture_unsafe");
  return { type: "svg", ...size.value } satisfies Found;
});

/** Says what a file is, unless whm has no use for it. */
export const recognise = Effect.fn("Picture.recognise")(function* (bytes: Uint8Array) {
  const found = Option.firstSomeOf([png(bytes), jpeg(bytes), woff2(bytes)]);
  return Option.isSome(found) ? found.value : yield* svg(bytes);
});
