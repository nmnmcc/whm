import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Option, Stream, String } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { TestClock } from "effect/testing";

import type { LookFileKind } from "#domain/Look";
import * as Attachments from "#server/Attachments";
import * as LookPages from "#server/http/Look";
import * as Look from "#server/Look";
import { office, operation } from "#server/Operation";
import * as Settings from "#server/Settings";

import { answerOf, stored } from "../support/desk.ts";
import * as World from "../support/world.ts";

const encoder = new TextEncoder();
const save = (kind: LookFileKind, bytes: Uint8Array) => Look.save(kind, Stream.make(bytes));
const drawing = (content: string, root = 'viewBox="0 0 240 60"') =>
  encoder.encode(`<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" ${root}>${content}</svg>`);

/** The beginning of a PNG, which says how large it is. */
const png = (width: number, height: number): Uint8Array => {
  const bytes = new Uint8Array(40);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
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

const files = Effect.map(office, ({ settings }) => settings.lookFiles);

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
        '<rect style="fill: url(https://evil.example/a)"/>',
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

  test.effect("keeps the files that are in use, and no others", () =>
    Effect.gen(function* () {
      yield* save("logo", png(10, 10));
      yield* save("logo", png(20, 20));
      yield* save("icon", png(30, 30));
      yield* operation(Look.remove("icon"));
      assert.lengthOf(yield* stored, 3);
      yield* TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe("2100-01-01T00:00:00Z")));
      yield* Attachments.sweep;
      const { icon, logo } = yield* files;
      assert.isNull(icon);
      assert.deepStrictEqual(yield* stored, [logo?.storedAs ?? ""]);
    }),
  );

  test.effect("is there for everyone, and stays the same under the address of its version", () =>
    Effect.gen(function* () {
      const monogram = yield* asked("/look/icon");
      assert.include(monogram.text, "<svg");
      assert.strictEqual((yield* asked("/look/logo")).status, 404);
      assert.strictEqual((yield* asked("/look/constructor")).status, 404);
      yield* save("logo", drawing("<title>Aoi</title>"));
      const logo = yield* asked("/look/logo?v=1");
      assert.include(logo.text, "<title>Aoi</title>");
      assert.include(logo.header("content-security-policy"), "sandbox");
      assert.include(logo.header("cache-control"), "immutable");
      assert.notInclude((yield* asked("/look/logo")).header("cache-control"), "immutable");
      yield* operation(Settings.save({ brandColor: "#ff0000" }));
      const colors = yield* asked("/look/colors.css");
      assert.include(colors.text, "--md-sys-color-primary:light-dark(");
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
      assert.isTrue(Option.isSome(Option.fromNullOr(settings.lookFiles.logo)));
      assert.strictEqual(
        yield* answerOf(operation(Settings.save({ suspendAfter: 20 }))),
        "termination_before_suspension",
      );
      assert.isFalse(String.isEmpty(settings.companyName));
    }),
  );
});
