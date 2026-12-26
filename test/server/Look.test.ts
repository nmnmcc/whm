import { deflateSync } from "node:zlib";

import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Record, Stream, String, Struct } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { LookFileId } from "#domain/Ids";
import { addressOf, LookFileKind } from "#domain/Look";
import * as LookPages from "#server/http/Look";
import * as Look from "#server/Look";
import { office, operation } from "#server/Operation";
import * as Settings from "#server/Settings";
import * as Stores from "#server/stores/Stores";

import { answerOf, stored } from "../support/desk.ts";
import * as World from "../support/world.ts";

const encoder = new TextEncoder();
const take = (kind: LookFileKind, bytes: Uint8Array, name = "file") =>
  Look.take(kind, { name, content: Stream.make(bytes) });
/** Takes in a file and has the rule of its kind name it. */
const save = (kind: LookFileKind, bytes: Uint8Array, name?: string) =>
  Effect.tap(take(kind, bytes, name), (file) => operation(Settings.save(Record.singleton(kind, file))));
const drawing = (content: string, root = 'viewBox="0 0 240 60"') =>
  encoder.encode(`<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" ${root}>${content}</svg>`);

/** A part of a PNG. Nobody looks at the sum at its end. */
const chunk = (name: string, content: Uint8Array) => {
  const bytes = new Uint8Array(12 + content.length);
  new DataView(bytes.buffer).setUint32(0, content.length);
  bytes.set(encoder.encode(name), 4);
  bytes.set(content, 8);
  return bytes;
};

/** A PNG in which every pixel is black, or only as many of its rows as there are. */
const png = (width: number, height: number, rows = height): Uint8Array => {
  const pixels = deflateSync(new Uint8Array(rows * (1 + width)));
  const size = new Uint8Array(13);
  new DataView(size.buffer).setUint32(0, width);
  new DataView(size.buffer).setUint32(4, height);
  size.set([8, 0, 0, 0, 0], 8);
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const parts = [chunk("IHDR", size), chunk("IDAT", pixels), chunk("IEND", new Uint8Array())];
  return Uint8Array.from([...signature, ...Array.flatMap(parts, Array.fromIterable)]);
};

/** A JPEG with a table before the segment that says how large it is. */
const jpeg = (width: number, height: number): Uint8Array =>
  Uint8Array.from(
    Array.flatten([
      [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00],
      [0xff, 0xc2, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff],
      Array.replicate(0, 20),
    ]),
  );

const files = Effect.map(office, ({ settings }) => Struct.pick(settings, LookFileKind.literals));
const later = TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2100-01-01T00:00:00Z")));

const asked = (path: string) =>
  Effect.gen(function* () {
    const answer = yield* HttpRouter.toHttpEffect(LookPages.layer);
    const request = HttpServerRequest.fromWeb(new Request(`https://my.example${path}`));
    return yield* answer.pipe(
      Effect.provideService(HttpServerRequest.HttpServerRequest, request),
      Effect.map((response) => HttpServerResponse.toWeb(response)),
      Effect.flatMap((response) =>
        Effect.map(
          Effect.promise(() => response.text()),
          (text) => ({
            text,
            status: response.status,
            header: (name: string) => response.headers.get(name) ?? "",
          }),
        ),
      ),
    );
  }).pipe(Effect.scoped);

layer(World.layer, { buildPerTest: true })("The look", (test) => {
  test.effect("has files that are known by what is in them", () =>
    Effect.gen(function* () {
      yield* save("logo", drawing('<g fill="url(#a)"><path d="M0 0h9"/></g><style>.a{fill:#fff}</style>'));
      yield* save("paperLogo", jpeg(640, 320));
      yield* save("icon", png(512, 512));
      const { icon, logo, paperLogo, typeface } = yield* files;
      World.isWith(logo ?? {}, { type: "svg", width: 240, height: 60 });
      World.isWith(paperLogo ?? {}, { type: "jpeg", width: 640, height: 320 });
      World.isWith(icon ?? {}, { type: "png", width: 512, height: 512 });
      assert.isNull(typeface);
      assert.strictEqual(yield* answerOf(save("paperLogo", drawing(""))), "picture_unreadable");
      assert.strictEqual(yield* answerOf(save("typeface", png(1, 1))), "picture_unreadable");
      assert.strictEqual(yield* answerOf(save("logo", encoder.encode("<html></html>"))), "picture_unreadable");
      // Whoever prints it would wait for the rest, or for the memory.
      assert.strictEqual(yield* answerOf(save("logo", png(20, 20, 19))), "picture_unreadable");
      assert.strictEqual(yield* answerOf(save("logo", png(50_000, 50_000, 1))), "picture_unreadable");
      assert.strictEqual(yield* answerOf(save("logo", new Uint8Array(1024 * 1024 + 1))), "picture_too_large");
    }),
  );

  test.effect("takes no drawing that could do something, or that fetches something", () =>
    Effect.gen(function* () {
      const harmful = [
        "<script>alert(1)</script>",
        '<path d="M0 0" onclick="alert(1)"/>',
        '<a href="https://evil.example"><path d="M0 0"/></a>',
        '<image href="https://evil.example/a.png"/>',
        '<use href="data:image/svg+xml;base64,AAAA"/>',
        "<style>@import 'https://evil.example/a.css';</style>",
        "<style>@im<!-- -->port 'https://evil.example/a.css';</style>",
        "<style>.a { fill: \\75rl(https://evil.example/a) }</style>",
        '<rect style="fill: url(https://evil.example/a)"/>',
        '<rect fill="u\\72l(https://evil.example/a)"/>',
        '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">a</div></foreignObject>',
        '<s:script xmlns:s="http://www.w3.org/2000/svg">alert(1)</s:script>',
        '<animate attributeName="href" to="javascript:alert(1)"/>',
        "<?xml-stylesheet href='https://evil.example/a.css'?>",
      ];
      const answers = yield* Effect.forEach(harmful, (content) => answerOf(save("logo", drawing(content))));
      assert.deepStrictEqual(answers, Array.replicate("picture_unsafe", harmful.length));
      assert.strictEqual(yield* answerOf(save("logo", drawing("", 'onload="a" viewBox="0 0 9 9"'))), "picture_unsafe");
    }),
  );

  test.effect("has its files in the draft and in the versions like any other rule", () =>
    Effect.gen(function* () {
      const first = yield* save("logo", png(10, 10), "C:\\Pictures\\aoi-logo.png");
      assert.strictEqual(first.name, "aoi-logo.png");
      const second = yield* take("logo", png(20, 20));
      yield* operation(Settings.draft({ logo: second }));
      assert.deepStrictEqual((yield* files).logo, first);
      assert.deepStrictEqual((yield* Settings.drafted).rules.logo, second);
      const number = yield* operation(Settings.save({ logo: second }));
      assert.deepStrictEqual((yield* files).logo, second);
      const { before, values } = yield* Settings.version(number);
      assert.deepStrictEqual([before.logo, values.logo], [first, second]);
      assert.isEmpty((yield* Settings.drafted).changes);
      yield* operation(Settings.save({ logo: null }));
      assert.isNull((yield* files).logo);
    }),
  );

  test.effect("believes nothing that is said of a file", () =>
    Effect.gen(function* () {
      const logo = yield* take("logo", png(10, 10), "logo.png");
      yield* operation(Settings.save({ logo: { ...logo, name: "other", type: "svg", width: 9000 } }));
      assert.deepStrictEqual((yield* files).logo, logo);
      // What is good for one place may be no good for another, and what is not there for none.
      const elsewhere = operation(Settings.save({ icon: logo }));
      assert.strictEqual(yield* answerOf(elsewhere), "reference_missing");
      const gone = { ...logo, id: LookFileId.make("0190a9b8-1234-7abc-8def-0123456789ab") };
      assert.strictEqual(yield* answerOf(operation(Settings.draft({ logo: gone }))), "reference_missing");
    }),
  );

  test.effect("keeps the files that a version or the draft names, and no others", () =>
    Effect.gen(function* () {
      yield* save("logo", png(10, 10));
      yield* save("logo", png(20, 20));
      yield* operation(Settings.draft({ icon: yield* take("icon", png(30, 30)) }));
      yield* take("icon", png(40, 40));
      yield* operation(Settings.forgetFiles);
      assert.lengthOf(yield* stored, 4);
      yield* later;
      yield* operation(Settings.forgetFiles);
      yield* Stores.sweep;
      assert.lengthOf(yield* stored, 3);
      yield* operation(Settings.undo("icon"));
      yield* operation(Settings.forgetFiles);
      yield* Stores.sweep;
      assert.lengthOf(yield* stored, 2);
    }),
  );

  test.effect("is there for everyone, and each file has an address of its own for good", () =>
    Effect.gen(function* () {
      const monogram = yield* asked("/look/icon");
      assert.include(monogram.text, "<svg");
      const logo = yield* save("logo", drawing("<title>Aoi</title>"));
      const shown = yield* asked(addressOf(logo));
      assert.include(shown.text, "<title>Aoi</title>");
      assert.include(shown.header("content-security-policy"), "sandbox");
      assert.include(shown.header("cache-control"), "immutable");
      assert.strictEqual((yield* asked("/look/files/logo")).status, 404);
      assert.strictEqual((yield* asked("/look/files/0190a9b8-1234-7abc-8def-0123456789ab")).status, 404);
      yield* operation(Settings.save({ brandColor: "#ff0000" }));
      const colors = yield* asked("/look/colors.css");
      assert.include(colors.text, "--main:light-dark(");
      assert.notStrictEqual(monogram.text, (yield* asked("/look/icon")).text);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Rules", (test) => {
  test.effect("that are not sent stay as they are", () =>
    Effect.gen(function* () {
      yield* operation(Settings.save({ suspendAfter: 5, terminateAfter: 10 }));
      yield* save("logo", png(10, 10));
      yield* operation(Settings.save({ companyName: "Aoi" }));
      const { settings } = yield* office;
      World.isWith(settings, { companyName: "Aoi", suspendAfter: 5, terminateAfter: 10 });
      assert.isNotNull(settings.logo);
      assert.strictEqual(
        yield* answerOf(operation(Settings.save({ suspendAfter: 20 }))),
        "termination_before_suspension",
      );
      assert.isFalse(String.isEmpty(settings.companyName));
    }),
  );
});
