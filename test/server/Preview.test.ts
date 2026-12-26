/** The pages for customers as the draft of the rules would make them, which staff see before anybody else does. */
import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Redacted, String } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";

import { staffCookie } from "#domain/api/Access";
import type { AdminId } from "#domain/Ids";
import type { Color } from "#domain/Look";
import { type Preview, previewOf } from "#domain/Preview";
import { Slug } from "#domain/Text";
import { widgetPreviewOf } from "#domain/Widgets";
import { Changes } from "#server/database/Changes";
import * as Answers from "#server/http/Answers";
import { Assets } from "#server/http/Assets";
import { Backend } from "#server/http/Backend";
import { operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";
import * as Settings from "#server/Settings";
import * as SiteClosings from "#server/SiteClosings";
import { schemeOf, sheetOf } from "#style/Colors";

import { addAdmin, addClerk, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** Nothing is built here, and no browser asks for scripts. */
const services = Layer.mergeAll(Backend.layer, Changes.layer, Assets.none).pipe(
  Layer.provideMerge(HttpServer.layerServices),
  Layer.provideMerge(World.layer),
);

/** What browsers get from here on, whether or not somebody is signed in as staff in them. */
const browser = Effect.gen(function* () {
  const answer = yield* HttpRouter.toHttpEffect(Answers.layer);
  return (path: string, id: AdminId | null = null) =>
    Effect.gen(function* () {
      const cookie =
        id === null
          ? ""
          : `${staffCookie.key}=${Redacted.value(yield* operation(Sessions.begin({ _tag: "Admin", id }, ["password"])))}`;
      const request = new Request(`https://my.example.com${path}`, { headers: { "accept-language": "en", cookie } });
      const response = HttpServerResponse.toWeb(
        yield* Effect.provideService(answer, HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(request)),
      );
      return { headers: response.headers, status: response.status, text: yield* Effect.promise(() => response.text()) };
    });
});

const asked = (preview: Partial<Preview> = {}) =>
  previewOf({ page: "home", language: "en", mode: "light", ...preview });

const draft = (id: AdminId, rules: Parameters<typeof Settings.draft>[0]) =>
  operation(Settings.draft(rules)).pipe(asAdmin(id));

const colorsOf = (color: Color) => sheetOf({ color, palette: "close" });

layer(services, { buildPerTest: true })("A preview", (test) => {
  test.effect("shows the draft, of which visitors see nothing", () =>
    Effect.gen(function* () {
      yield* World.setRules({ startHeadline: { en: "Hosting in Berlin" } });
      const root = yield* addAdmin("Root");
      yield* draft(root, { startHeadline: { en: "Hosting in Vienna" } });
      const open = yield* browser;
      const [before, preview, after] = yield* Effect.all([open("/"), open(asked(), root), open("/")]);
      assert.include(preview.text, "Hosting in Vienna");
      for (const { text } of [before, after]) {
        assert.include(text, "Hosting in Berlin");
        assert.notInclude(text, "Vienna");
      }
      // What was already made for visitors is not taken for the draft either.
      assert.include((yield* open(asked(), root)).text, "Hosting in Vienna");
    }),
  );

  test.effect("is a page of a stranger on which nothing runs and nothing can be pressed", () =>
    Effect.gen(function* () {
      const root = yield* addAdmin("Root");
      const { headers, status, text } = yield* (yield* browser)(asked({ mode: "dark", language: "de" }), root);
      assert.strictEqual(status, 200);
      assert.match(text, /<html[^>]* lang="de"/u);
      assert.match(text, /<html[^>]* data-mode="dark"/u);
      assert.include(text, '<div id="app" inert>');
      // What search engines read is no script, though it is written as one.
      assert.notMatch(text, /<script(?! type="application\/ld\+json")/u);
      assert.notInclude(text, "Root");
      const policy = headers.get("content-security-policy") ?? "";
      assert.include(policy, "default-src 'none'");
      assert.notInclude(policy, "script-src");
      assert.include(policy, "sandbox allow-same-origin");
      assert.include(policy, "frame-ancestors 'self'");
      assert.strictEqual(headers.get("cache-control"), "no-store");
    }),
  );

  test.effect("has the colours that are being chosen, and the style sheet of the draft", () =>
    Effect.gen(function* () {
      const root = yield* addAdmin("Root");
      yield* draft(root, { brandColor: "#0a6549", ownStyles: ".foot::after { content: '</style><script>' }" });
      const open = yield* browser;

      const waiting = yield* open(asked(), root);
      assert.include(waiting.text, colorsOf("#0a6549"));
      assert.include(waiting.text, ".foot::after { content: '<\\/style><script>' }");
      assert.include((yield* open(asked({ brandColor: "#0d51d3" }), root)).text, colorsOf("#0d51d3"));
    }),
  );

  test.effect("shows a mail, by day and by night", () =>
    Effect.gen(function* () {
      const root = yield* addAdmin("Root");
      yield* draft(root, { companyName: "Aoi Hosting", brandColor: "#0d51d3" });
      const open = yield* browser;
      const day = yield* open(asked({ page: "mail" }), root);
      assert.include(day.text, "Aoi Hosting");
      assert.include(day.text, `background: ${schemeOf({ color: "#0d51d3", palette: "close" }, false).main}`);
      assert.include(day.text, "@media not all");
      const night = yield* open(asked({ page: "mail", mode: "dark" }), root);
      assert.include(night.text, "@media all");
    }),
  );

  test.effect("is open while the site is closed", () =>
    Effect.gen(function* () {
      yield* World.setRules({ startHeadline: { en: "Hosting in Berlin" } });
      const root = yield* addAdmin("Root");
      const closing = { startsAt: null, endsAt: null, announcedFor: 0, text: { en: "Back at nine." }, url: null };
      yield* operation(SiteClosings.save(closing)).pipe(asAdmin(root));
      const home = yield* (yield* browser)(asked(), root);
      assert.strictEqual(home.status, 200);
      assert.include(home.text, "Hosting in Berlin");
      assert.notInclude(home.text, "Back at nine.");
    }),
  );

  test.effect("of a widget has the script that own websites have, and is there for staff alone", () =>
    Effect.gen(function* () {
      const root = yield* addAdmin("Root");
      const open = yield* browser;
      const path = widgetPreviewOf({ widget: "product", product: Slug.make("starter"), language: "de" });
      const { headers, status, text } = yield* open(path, root);
      assert.strictEqual(status, 200);
      assert.include(text, '<span data-wsctl-price="starter"></span>');
      assert.include(text, "/embed.js");
      const policy = headers.get("content-security-policy") ?? "";
      assert.include(policy, "script-src 'self';");
      assert.include(policy, "frame-ancestors 'self'");
      assert.strictEqual((yield* open(path)).status, 404);
      const { status: odd } = yield* open('/admin/preview/widget?widget=product&product="><script>&language=de', root);
      assert.strictEqual(odd, 404);
    }),
  );

  test.effect("shows what a new account is asked, as the draft has it, and nobody else comes that far", () =>
    Effect.gen(function* () {
      yield* World.setRules({ registration: "open" });
      const root = yield* addAdmin("Root");
      const open = yield* browser;
      const phone = "account.phone";
      assert.notInclude((yield* open(asked({ page: "signUp" }), root)).text, phone);
      yield* draft(root, { requiredFields: ["phone"] });
      const { text } = yield* open(asked({ page: "signUp" }), root);
      assert.include(text, "reader@example.com");
      assert.include(text, phone);
      const { text: theirs } = yield* open("/register");
      assert.notInclude(theirs, "reader@example.com");
      assert.notInclude(theirs, phone);
    }),
  );

  test.effect("has one address, in whatever order its parts come", () =>
    Effect.sync(() => {
      assert.strictEqual(
        previewOf({ brandCorners: "soft", brandColor: "#0a6549", mode: "light", language: "en", page: "home" }),
        asked({ brandColor: "#0a6549", brandCorners: "soft" }),
      );
    }),
  );

  test.effect("is there for those who may see the settings", () =>
    Effect.gen(function* () {
      const root = yield* addAdmin("Root");
      const helper = yield* addClerk("Helper", ["support"]).pipe(asAdmin(root));
      const open = yield* browser;
      assert.strictEqual((yield* open(asked(), helper)).status, 404);
      assert.strictEqual((yield* open(asked())).status, 404);
      assert.strictEqual((yield* open(asked(), root)).status, 200);
      const wrong = String.replace("page=home", "page=cellar")(asked());
      assert.strictEqual((yield* open(wrong, root)).status, 404);
    }),
  );
});
