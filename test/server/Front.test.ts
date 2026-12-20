import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";

import * as Front from "#server/Front";
import { Assets } from "#server/http/Assets";
import { Backend } from "#server/http/Backend";
import * as Look from "#server/http/Look";
import * as Pages from "#server/http/Pages";
import { inquiry, operation } from "#server/Operation";
import * as OwnWords from "#server/OwnWords";

import * as World from "../support/world.ts";

/** Nothing is built here, and no browser asks for scripts. */
const services = Layer.merge(Backend.layer, Layer.succeed(Assets, { vite: null, tags: () => "" })).pipe(
  Layer.provideMerge(HttpServer.layerServices),
  Layer.provideMerge(World.layer),
);

const asked = (path: string, language = "en") =>
  Effect.gen(function* () {
    const answer = yield* HttpRouter.toHttpEffect(Layer.merge(Pages.layer, Look.layer));
    const request = new Request(`https://my.example.com${path}`, { headers: { "accept-language": language } });
    const response = yield* Effect.provideService(
      answer,
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(request),
    );
    return yield* Effect.promise(() => HttpServerResponse.toWeb(response).text());
  }).pipe(Effect.scoped);

const save = (id: string, text: string) => operation(OwnWords.save({ language: "en", id, text }));
const found = (search: string) => inquiry(OwnWords.list({ language: "en", search }));

layer(services)("What visitors find", (test) => {
  test.effect("is what the operator has written, in the language of whoever reads it", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        startHeadline: { en: "Hosting that stays up", de: "Hosting, das läuft" },
        startText: { en: "Since 2009" },
        startParts: ["panels"],
        startPanels: [{ title: { en: "Moved for free" }, text: {}, url: "https://one.example/move" }],
      });
      assert.deepStrictEqual(yield* inquiry(Front.start("de")), {
        headline: { text: "Hosting, das läuft", language: "de" },
        text: { text: "Since 2009", language: "en" },
        parts: ["panels"],
        panels: [{ title: { text: "Moved for free", language: "en" }, text: null, url: "https://one.example/move" }],
      });
      const page = yield* asked("/", "de");
      assert.include(page, "Hosting, das läuft</h1>");
      assert.include(page, '<a href="https://one.example/move">Moved for free</a>');
      assert.notInclude(page, "/admin");
    }),
  );

  test.effect("has the menu, the foot and the texts of the operator around it", () =>
    Effect.gen(function* () {
      yield* World.setRules({
        menu: [
          { _tag: "Link", label: { en: "Blog" }, url: "https://blog.example/" },
          { _tag: "Page", page: "Help" },
        ],
        footerLinks: [{ label: { en: "Legal notice" }, url: "https://one.example/legal" }],
        socialAccounts: [{ network: "mastodon", url: "https://social.example/@one" }],
        pageHeader: { en: "<b>Half price</b> at https://one.example/sale" },
        privacyUrl: "https://one.example/privacy",
      });
      const page = yield* asked("/help");
      assert.match(page, /href="https:\/\/blog.example\/".*href="\/help"/s);
      assert.notInclude(page, 'href="/status"');
      assert.include(page, 'href="https://one.example/legal"');
      assert.include(page, 'href="https://one.example/privacy"');
      assert.include(page, 'aria-label="Mastodon"');
      assert.include(page, "&lt;b&gt;Half price&lt;/b&gt;");
      assert.include(page, '<a href="https://one.example/sale"');
    }),
  );

  test.effect("has the style sheet of the operator, which staff never get", () =>
    Effect.gen(function* () {
      const sheet = "h1 { color: rebeccapurple }";
      yield* World.setRules({ ownStyles: sheet });
      assert.include(yield* asked("/"), "/look/own.css?v=");
      assert.include(yield* asked("/login"), "/look/own.css?v=");
      assert.notInclude(yield* asked("/admin/login"), "/look/own.css");
      assert.strictEqual(yield* asked("/look/own.css"), sheet);
    }),
  );

  test.effect("says what the operator says, if it has what the text of whm has", () =>
    Effect.gen(function* () {
      yield* World.setRules({});
      yield* save("pages.titles.Store", "Our offers");
      assert.include(yield* asked("/store"), "Our offers</h1>");
      assert.notInclude(yield* asked("/store", "de"), "Our offers");
      assert.deepStrictEqual((yield* found("our OFFERS")).texts, [
        { id: "pages.titles.Store", usual: "Store", own: "Our offers" },
      ]);

      const welcome = "pages.home.welcome";
      World.isWith(yield* Effect.flip(save(welcome, "Welcome")), { rule: "text_places_wrong", detail: "{{1}}" });
      World.isWith(yield* Effect.flip(save(welcome, "Welcome {{1}} {{2}}")), {
        rule: "text_places_wrong",
        detail: "{{1}}",
      });
      yield* save(welcome, "{{1}} says hello");
      assert.include(yield* asked("/"), " says hello</h1>");

      yield* save("pages.titles.Store", "");
      assert.notInclude(yield* asked("/store"), "Our offers");
      assert.strictEqual((yield* Effect.flip(save("pages.titles.Nowhere", "Here")))._tag, "NotFound");
    }),
  );
});
