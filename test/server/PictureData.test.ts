import { assert, layer } from "@effect/vitest";
import { Array, Effect, Option, Stream, String } from "effect";

import { PictureType } from "#domain/Pictures";
import * as Attachments from "#server/Attachments";
import { measuresOf, plain } from "#server/PictureData";
import { joined } from "#server/stores/Bytes";
import * as Stores from "#server/stores/Stores";

import * as World from "../support/world.ts";

const encoder = new TextEncoder();
const text = (letters: string) => encoder.encode(letters);
const bytes = (...values: ReadonlyArray<number>) => Uint8Array.from(values);

/** A number of so many bytes, the highest first. */
const number = (value: number, size: number) =>
  Uint8Array.from(Array.makeBy(size, (index) => (value >>> (8 * (size - 1 - index))) & 0xff));

/** A part of a JPEG. */
const part = (marker: number, ...content: ReadonlyArray<Uint8Array>) => {
  const inside = joined(content);
  return joined([bytes(0xff, marker), number(inside.length + 2, 2), inside]);
};

/** What a camera writes: how it was held, and where. */
const exif = (way: number) =>
  part(
    0xe1,
    text("Exif\0\0MM\0*"),
    number(8, 4),
    number(2, 2),
    joined([number(0x0112, 2), number(3, 2), number(1, 4), number(way, 2), number(0, 2)]),
    joined([number(0x8825, 2), number(4, 2), number(1, 4), number(38, 4)]),
    number(0, 4),
    text("52.5200 N 13.4050 E"),
  );

const start = bytes(0xff, 0xd8);
const end = bytes(0xff, 0xd9);
const jfif = part(0xe0, text("JFIF\0"), bytes(1, 1, 0, 0, 1, 0, 1, 0, 0));
const colours = part(0xe2, text("ICC_PROFILE\0"), bytes(1, 1, 7, 7, 7));
const tables = part(0xdb, bytes(0, 1, 2, 3));
/** Compressed data with an `FF` that is one, and a restart. */
const scan = joined([part(0xda, bytes(1, 1, 0, 0, 63, 0)), bytes(0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56)]);

const photo = (way: number) =>
  joined([
    start,
    jfif,
    exif(way),
    part(0xe1, text("http://ns.adobe.com/xap/1.0/\0<x>52.5200 N</x>")),
    colours,
    part(0xe2, text("MPF\0MM\0*")),
    part(0xed, text("Photoshop 3.0\0Ada Lovelace")),
    part(0xfe, text("taken by Ada")),
    tables,
    scan,
    tables,
    scan,
    end,
    // The picture for small screens, in which the camera writes all of it again.
    joined([start, exif(way), tables, scan, end]),
  ]);

/** A photo of so many megabytes that has nothing but the same again and again. */
const filled = (megabytes: number, one: Uint8Array) =>
  joined([start, jfif, ...Array.replicate(one, Math.ceil((megabytes * 1024 * 1024) / one.length))]);

const holds = (whole: Uint8Array, letters: string) => String.includes(letters)(new TextDecoder("latin1").decode(whole));

const chunk = (name: string, content: Uint8Array) =>
  joined([number(content.length, 4), text(name), content, bytes(1, 2, 3, 4)]);
const beginning = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

const little = (value: number) => number(value, 4).toReversed();
const webpPart = (name: string, content: Uint8Array) =>
  joined([text(name), little(content.length), content, new Uint8Array(content.length % 2)]);
const webp = (...parts: ReadonlyArray<Uint8Array>) => {
  const inside = joined(parts);
  return joined([text("RIFF"), little(inside.length + 4), text("WEBP"), inside]);
};

const sizes = (type: PictureType, whole: Uint8Array) => Option.getOrNull(measuresOf(type, whole));

layer(World.layer, { buildPerTest: true })("What pictures tell", (test) => {
  test("a photo keeps what shows it and how it is held, and not where it was taken or by whom", () => {
    const kept = plain["image/jpeg"](photo(6));
    const held = joined([
      bytes(0xff, 0xe1, 0, 34),
      text("Exif\0\0MM\0*"),
      number(8, 4),
      number(1, 2),
      joined([number(0x0112, 2), number(3, 2), number(1, 4), number(6, 2), number(0, 2)]),
      number(0, 4),
    ]);
    assert.deepStrictEqual(kept, joined([start, jfif, held, colours, tables, scan, tables, scan, end]));
    // One that is held as usual says nothing of it, and nothing is taken from what is plain already.
    const usual = plain["image/jpeg"](photo(1));
    assert.deepStrictEqual(usual, joined([start, jfif, colours, tables, scan, tables, scan, end]));
    assert.deepStrictEqual(plain["image/jpeg"](usual), usual);
    assert.deepStrictEqual(plain["image/jpeg"](kept), kept);
  });

  test("a photo that breaks off, or is none at all, is not read beyond its end", () => {
    const whole = photo(6);
    Array.forEach(Array.range(0, whole.length), (length) => {
      assert.isFalse(holds(plain["image/jpeg"](whole.subarray(0, length)), "52.5"));
    });
    const noise = joined([start, bytes(0xff, 0xe1, 0xff, 0xff), text("52.5200 N")]);
    assert.isFalse(holds(plain["image/jpeg"](noise), "52.5"));
    assert.deepStrictEqual(plain["image/png"](beginning), beginning);
  });

  test("each kind says how large it is as it is looked at", () => {
    // 640 pixels wide and 480 high, as each of them writes it.
    const frame = part(0xc2, bytes(8), number(480, 2), number(640, 2), bytes(3));
    // A table begins with a marker from the same range, and says nothing of that.
    const lying = (way: number) =>
      joined([start, jfif, exif(way), part(0xc4, number(7, 4), number(7, 4)), frame, scan, end]);
    const wide = { width: 640, height: 480 };
    const tall = { width: 480, height: 640 };
    assert.deepStrictEqual(sizes("image/jpeg", lying(1)), wide);
    assert.deepStrictEqual(sizes("image/jpeg", lying(3)), wide);
    assert.deepStrictEqual(sizes("image/jpeg", lying(6)), tall);
    assert.deepStrictEqual(sizes("image/jpeg", plain["image/jpeg"](lying(6))), tall);

    const two = (value: number) => number(value, 2).toReversed();
    assert.deepStrictEqual(sizes("image/gif", joined([text("GIF89a"), two(640), two(480)])), wide);
    const head = chunk("IHDR", joined([number(640, 4), number(480, 4), bytes(8, 6, 0, 0, 0)]));
    assert.deepStrictEqual(sizes("image/png", joined([beginning, head])), wide);

    const three = (value: number) => number(value, 3).toReversed();
    const canvas = webpPart("VP8X", joined([new Uint8Array(4), three(639), three(479)]));
    assert.deepStrictEqual(sizes("image/webp", webp(canvas)), wide);
    const lossless = webpPart("VP8L", joined([bytes(0x2f), little(639 | (479 << 14)), new Uint8Array(8)]));
    assert.deepStrictEqual(sizes("image/webp", webp(lossless)), wide);
    const usual = webpPart("VP8 ", joined([new Uint8Array(6), two(640), two(480), new Uint8Array(4)]));
    assert.deepStrictEqual(sizes("image/webp", webp(usual)), wide);

    // One that breaks off says nothing, and neither does any noise.
    Array.forEach(PictureType.literals, (type) => {
      Array.forEach([bytes(), bytes(0xff, 0xd8, 0xff), new Uint8Array(40)], (broken) => {
        assert.isNull(sizes(type, broken));
      });
    });
  });

  test("a PNG and a WebP keep what shows them alone", () => {
    const shown = [chunk("IHDR", number(1, 4)), chunk("gAMA", number(1, 4)), chunk("IDAT", number(1, 4))];
    const last = chunk("IEND", bytes());
    const told = [chunk("tEXt", text("Author\0Ada")), chunk("eXIf", text("52.5200 N")), chunk("vpAg", bytes(1))];
    assert.deepStrictEqual(
      plain["image/png"](joined([beginning, ...shown, ...told, last, text("52.5200 N")])),
      joined([beginning, ...shown, last]),
    );
    const canvas = (flags: number) => webpPart("VP8X", joined([bytes(flags), new Uint8Array(9)]));
    const image = webpPart("VP8 ", bytes(1, 2, 3));
    assert.deepStrictEqual(
      plain["image/webp"](
        webp(canvas(0b0001_1100), image, webpPart("EXIF", text("52.5")), webpPart("XMP ", text("<x/>"))),
      ),
      webp(canvas(0b0001_0000), image),
    );
  });

  test.effect("what people send is written without it, however it arrives, and what staff put up stays as it is", () =>
    Effect.gen(function* () {
      const whole = photo(6);
      const content = Stream.map(Stream.fromIterable(whole), (byte) => bytes(byte));
      const written = (kind: "attachments" | "downloads" | "portraits", name = "rack.jpg") =>
        Effect.gen(function* () {
          const files = yield* Attachments.withFiles([{ name, content }], Effect.succeed, kind);
          const read = yield* Effect.forEach(files, (file) => Stream.mkUint8Array(Stores.contentOf(file)));
          assert.deepStrictEqual(
            Array.map(files, ({ size }) => size),
            Array.map(read, ({ length }) => length),
          );
          return joined(read);
        });
      assert.deepStrictEqual(yield* written("attachments"), plain["image/jpeg"](whole));
      assert.deepStrictEqual(yield* written("portraits"), plain["image/jpeg"](whole));
      // Whatever its name says, a picture is one.
      assert.deepStrictEqual(yield* written("attachments", "rack.txt"), plain["image/jpeg"](whole));
      assert.deepStrictEqual(yield* written("downloads"), whole);
    }),
  );

  test("a file that is made to keep wsctl busy is read as fast as any other", () => {
    // It says that it has as many entries as there can be, and has none.
    const boasting = part(0xe1, text("Exif\0\0MM\0*"), number(8, 4), number(0xffff, 2), number(0, 4));
    const files = [filled(1, boasting), filled(16, bytes(0)), filled(16, bytes(0xff, 0x01)), filled(16, part(0xe2))];
    const times = Array.map(files, (file) => {
      const before = performance.now();
      plain["image/jpeg"](file);
      return performance.now() - before;
    });
    assert.deepStrictEqual(
      Array.filter(times, (time) => time > 1000),
      [],
    );
  });
});
