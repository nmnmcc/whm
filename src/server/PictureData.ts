/**
 * What pictures tell besides what they show. Cameras write down where a photo
 * was taken, when and with which device, and programs who has changed it and
 * what it was before. Whoever sends one seldom knows that. So a picture keeps
 * the parts that are needed to show it, and nothing else. It looks as before to
 * the last bit, as nothing is compressed again.
 */
import { Array, Number, Option, Stream, String } from "effect";

import { type PictureType, pictureTypeOf } from "#domain/Pictures";

import { joined, sizeOf } from "./stores/Bytes.ts";

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const latin = new TextDecoder("latin1");

/** Whether some bytes begin with these letters. */
const begins = (bytes: Uint8Array, letters: string): boolean =>
  latin.decode(bytes.subarray(0, letters.length)) === letters;

/** A part of a file and where the next one begins, if there is one. */
type Step = readonly [kept: ReadonlyArray<Uint8Array>, next: number];

/** No camera or program makes a picture of so many parts. What comes after them is left out, as it only keeps us busy. */
const mostParts = 50_000;

/** What is kept of a file whose parts stand one after the other. */
const walk = (from: number, to: number, step: (at: number) => Step): Uint8Array =>
  joined(
    Array.flatten(
      Array.unfold({ at: from, count: 0 }, ({ at, count }) => {
        if (at >= to || count === mostParts) return Option.none();
        const [kept, next] = step(at);
        return Option.some([kept, { at: next, count: count + 1 }]);
      }),
    ),
  );

/** In which of eight ways a photo is held to be looked at, as Exif has it (TIFF 6.0, tag 274). */
const orientationOf = (exif: Uint8Array): Option.Option<number> => {
  const tiff = exif.subarray(6);
  if (tiff.length < 14) return Option.none();
  const view = viewOf(tiff);
  const isLittle = begins(tiff, "II");
  const directory = view.getUint32(4, isLittle);
  if (directory + 2 > tiff.length) return Option.none();
  const first = directory + 2;
  // It can say that there are more than it has.
  const count = Number.min(view.getUint16(directory, isLittle), Math.floor((tiff.length - first) / 12));
  const entries = Array.unfold(0, (index) =>
    index < count ? Option.some([first + index * 12, index + 1]) : Option.none(),
  );
  return Array.findFirst(entries, (entry) => view.getUint16(entry, isLittle) === 0x0112).pipe(
    Option.map((entry) => view.getUint16(entry + 8, isLittle)),
    Option.filter((way) => way > 1 && way <= 8),
  );
};

/** A part of a JPEG that says how the photo is held, and nothing else. */
const heldAs = (way: number): Uint8Array =>
  joined([
    Uint8Array.of(0xff, 0xe1, 0, 34),
    new TextEncoder().encode("Exif\0\0MM\0*"),
    // One entry, which is a number of 16 bits. No other list of entries follows.
    Uint8Array.of(0, 0, 0, 8, 0, 1),
    Uint8Array.of(0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, way, 0, 0),
    Uint8Array.of(0, 0, 0, 0),
  ]);

const isOf = (marker: number, from: number, to: number): boolean =>
  Number.between(marker, { minimum: from, maximum: to });

/** What is kept of a part of a JPEG: what shows it, its colours, and how it is held. */
const ofJpeg = (marker: number, part: Uint8Array): ReadonlyArray<Uint8Array> => {
  const content = part.subarray(4);
  // Another size than this has a small picture in it, which can show what was cut off.
  if (marker === 0xe0) return begins(content, "JFIF\0") && part.length === 18 ? [part] : [];
  if (marker === 0xe1 && begins(content, "Exif\0\0")) {
    return Option.match(orientationOf(content), { onNone: () => [], onSome: (way) => [heldAs(way)] });
  }
  if (marker === 0xe2) return begins(content, "ICC_PROFILE\0") ? [part] : [];
  if (marker === 0xee) return begins(content, "Adobe") ? [part] : [];
  return isOf(marker, 0xe1, 0xef) || marker === 0xfe ? [] : [part];
};

/** Where the next marker is after compressed data, in which `FF` is followed by a zero or counts restarts. */
const nextMarker = (bytes: Uint8Array, from: number): number => {
  for (let at = bytes.indexOf(0xff, from); at !== -1; at = bytes.indexOf(0xff, at + 1)) {
    const next = bytes[at + 1] ?? 0;
    if (next !== 0 && !isOf(next, 0xd0, 0xd7)) return at;
  }
  return bytes.length;
};

/** A JPEG up to its end. What stands behind that is another picture, with all that the camera knows. */
const plainJpeg = (bytes: Uint8Array): Uint8Array =>
  walk(0, bytes.length, (at): Step => {
    const marker = bytes[at + 1];
    // A marker can have more than one `FF` before it, and what is no marker shows nothing.
    if (bytes[at] !== 0xff || marker === undefined || marker === 0xff) return [[], nextMarker(bytes, at + 1)];
    if (marker === 0xd9) return [[bytes.subarray(at, at + 2)], bytes.length];
    if (marker === 0xd8 || marker === 0x01 || isOf(marker, 0xd0, 0xd7)) return [[bytes.subarray(at, at + 2)], at + 2];
    const [high = 0, low = 0] = bytes.subarray(at + 2, at + 4);
    const end = at + 2 + high * 256 + low;
    if (marker !== 0xda) return [ofJpeg(marker, bytes.subarray(at, end)), end];
    const next = nextMarker(bytes, end);
    return [[bytes.subarray(at, next)], next];
  });

/**
 * The parts of a PNG beside those without which it cannot be shown, whose names begin with a capital letter. The last
 * three are the frames of one that moves.
 */
const ofPng = String.split("tRNS gAMA cHRM sRGB iCCP cICP mDCV cLLI sBIT bKGD hIST pHYs sPLT acTL fcTL fdAT", " ");

const plainPng = (bytes: Uint8Array): Uint8Array => {
  const view = viewOf(bytes);
  const parts = walk(8, bytes.length, (at): Step => {
    // A part has its length, its name and a checksum around what it holds.
    if (at + 12 > bytes.length) return [[], bytes.length];
    const end = at + 12 + view.getUint32(at);
    const name = latin.decode(bytes.subarray(at + 4, at + 8));
    const isShown = /^[A-Z]/.test(name) || Array.contains(ofPng, name);
    return [isShown ? [bytes.subarray(at, end)] : [], name === "IEND" ? bytes.length : end];
  });
  return joined([bytes.subarray(0, 8), parts]);
};

const ofWebp = ["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"];

const plainWebp = (bytes: Uint8Array): Uint8Array => {
  const view = viewOf(bytes);
  const parts = walk(12, bytes.length, (at): Step => {
    if (at + 8 > bytes.length) return [[], bytes.length];
    const size = view.getUint32(at + 4, true);
    const end = at + 8 + size + (size % 2);
    const part = bytes.slice(at, end);
    const name = latin.decode(part.subarray(0, 4));
    // It says which parts there are: Exif and XMP are not there any more.
    if (name === "VP8X") part.set([(part[8] ?? 0) & 0b1111_0011], 8);
    return [Array.contains(ofWebp, name) ? [part] : [], end];
  });
  const whole = joined([bytes.subarray(0, 12), parts]);
  viewOf(whole).setUint32(4, whole.length - 8, true);
  return whole;
};

/** A picture without what it does not show. A GIF has no place for what cameras know. */
export const plain: Readonly<Record<PictureType, (bytes: Uint8Array) => Uint8Array>> = {
  "image/gif": (bytes) => bytes,
  "image/jpeg": plainJpeg,
  "image/png": plainPng,
  "image/webp": plainWebp,
};

/** How large a picture is, in pixels. */
export interface Measures {
  readonly width: number;
  readonly height: number;
}

/** The parts of a JPEG between its beginning and its compressed data, each with its marker. */
const headOf = (bytes: Uint8Array): ReadonlyArray<readonly [marker: number, part: Uint8Array]> =>
  Array.unfold(2, (at) => {
    const [mark, marker = 0xda, high = 0, low = 0] = bytes.subarray(at, at + 4);
    if (mark !== 0xff || marker === 0xda) return Option.none();
    const end = at + 2 + high * 256 + low;
    return Option.some([[marker, bytes.subarray(at, end)], end]);
  });

/** Whether a part of a JPEG says how large it is. Three of the numbers between are of something else. */
const isFrame = (marker: number): boolean => isOf(marker, 0xc0, 0xcf) && !Array.contains([0xc4, 0xc8, 0xcc], marker);

const ofJpegHead = (bytes: Uint8Array): Option.Option<Measures> => {
  const parts = headOf(bytes);
  // Whoever took a photo upright has it lying in the file, with a note to turn it.
  const isTurned = Array.some(
    parts,
    ([marker, part]) => marker === 0xe1 && Option.exists(orientationOf(part.subarray(4)), (way) => way >= 5),
  );
  return Array.findFirst(parts, ([marker, part]) => isFrame(marker) && part.length >= 9).pipe(
    Option.map(([, part]) => {
      const [height, width] = [viewOf(part).getUint16(5), viewOf(part).getUint16(7)];
      return isTurned ? { width: height, height: width } : { width, height };
    }),
  );
};

/** Each of the three kinds of WebP says it in its own way: one with several parts, one without loss, and the first one. */
const ofWebpHead = (bytes: Uint8Array): Option.Option<Measures> => {
  if (bytes.length < 30) return Option.none();
  const view = viewOf(bytes);
  const name = latin.decode(bytes.subarray(12, 16));
  if (name === "VP8X") {
    // Each is a number of 24 bits, and one less than what it means.
    const at = (place: number) => view.getUint16(place, true) + (bytes[place + 2] ?? 0) * 0x1_0000 + 1;
    return Option.some({ width: at(24), height: at(27) });
  }
  if (name === "VP8L") {
    const both = view.getUint32(21, true);
    return Option.some({ width: (both & 0x3fff) + 1, height: ((both >>> 14) & 0x3fff) + 1 });
  }
  return name === "VP8 "
    ? Option.some({ width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff })
    : Option.none();
};

const heads: Readonly<Record<PictureType, (bytes: Uint8Array) => Option.Option<Measures>>> = {
  "image/gif": (bytes) =>
    bytes.length < 10
      ? Option.none()
      : Option.some({ width: viewOf(bytes).getUint16(6, true), height: viewOf(bytes).getUint16(8, true) }),
  "image/jpeg": ofJpegHead,
  "image/png": (bytes) =>
    bytes.length < 24
      ? Option.none()
      : Option.some({ width: viewOf(bytes).getUint32(16), height: viewOf(bytes).getUint32(20) }),
  "image/webp": ofWebpHead,
};

/** How large a picture is as it is looked at. Of a file that breaks off before it says so nothing is known. */
export const measuresOf = (type: PictureType, bytes: Uint8Array): Option.Option<Measures> =>
  Option.filter(heads[type](bytes), ({ height, width }) => width > 0 && height > 0);

/** What is known of a file after its first pieces. What is held was not passed on yet. */
type Reading =
  | { readonly is: "unknown" | "picture"; readonly held: ReadonlyArray<Uint8Array> }
  | { readonly is: "other" };

/** As many bytes say what kind of picture a file is, if it is one. */
const enough = 12;

const begun = (): Reading => ({ is: "unknown", held: [] });

/** The content of a file. A picture is read as a whole, and goes on without what it does not show. */
export const withoutTraces = <E, R>(content: Stream.Stream<Uint8Array, E, R>): Stream.Stream<Uint8Array, E, R> =>
  Stream.mapAccum(
    content,
    begun,
    (reading, piece): readonly [Reading, ReadonlyArray<Uint8Array>] => {
      if (reading.is === "other") return [reading, [piece]];
      const held = [...reading.held, piece];
      if (reading.is === "picture" || sizeOf(held) < enough) return [{ ...reading, held }, []];
      return Option.isSome(pictureTypeOf(joined(held))) ? [{ is: "picture", held }, []] : [{ is: "other" }, held];
    },
    {
      onHalt: (reading) => {
        if (reading.is === "other") return [];
        const whole = joined(reading.held);
        return [Option.match(pictureTypeOf(whole), { onNone: () => whole, onSome: (type) => plain[type](whole) })];
      },
    },
  );
