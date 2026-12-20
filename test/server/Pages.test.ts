import { assert, layer } from "@effect/vitest";
import { Deferred, Effect, Fiber, Layer, Redacted } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import * as Captcha from "#server/Captcha";
import { Assets } from "#server/http/Assets";
import { Backend } from "#server/http/Backend";
import * as Pages from "#server/http/Pages";
import { operation } from "#server/Operation";

import * as World from "../support/world.ts";

/** Nothing is built here, and no browser asks for scripts. */
const services = Layer.merge(Backend.layer, Layer.succeed(Assets, { vite: null, tags: () => "" })).pipe(
  Layer.provideMerge(HttpServer.layerServices),
  Layer.provideMerge(World.layer),
);

/** Waits until someone waits for what the database does not give out yet. */
const held = SqlClient.SqlClient.use((client) => client`SELECT FROM pg_locks WHERE NOT granted`).pipe(
  Effect.repeat({ while: (rows) => rows.length === 0 }),
);

layer(services)("A page", (test) => {
  test.effect("is whole, however long the database takes", () =>
    Effect.gen(function* () {
      yield* World.addProduct({ prices: { monthly: 500 }, values: { name: { en: "Slow but sure" } } });
      const answer = yield* HttpRouter.toHttpEffect(Pages.layer);
      const free = yield* Deferred.make<void>();
      const isTaken = yield* Deferred.make<void>();
      const other = yield* Effect.forkChild(
        operation(
          Effect.gen(function* () {
            yield* SqlClient.SqlClient.use((client) => client`LOCK TABLE products`);
            yield* Deferred.succeed(isTaken, undefined);
            yield* Deferred.await(free);
          }),
        ),
      );
      yield* Deferred.await(isTaken);

      const request = HttpServerRequest.fromWeb(new Request("https://my.example.com/store"));
      const page = yield* answer.pipe(
        Effect.provideService(HttpServerRequest.HttpServerRequest, request),
        Effect.map((response) => HttpServerResponse.toWeb(response)),
        Effect.forkChild,
      );
      yield* held;
      yield* TestClock.adjust("1 minute");
      yield* Deferred.succeed(free, undefined);
      yield* Fiber.join(other);

      const text = yield* Effect.flatMap(Fiber.join(page), (response) => Effect.promise(() => response.text()));
      assert.include(text, "Slow but sure");
    }),
  );

  test.effect("lets the browser load from no one else, but from the service that tells people from programs", () =>
    Effect.gen(function* () {
      const answer = yield* HttpRouter.toHttpEffect(Pages.layer);
      const policy = Effect.map(
        Effect.provideService(
          answer,
          HttpServerRequest.HttpServerRequest,
          HttpServerRequest.fromWeb(new Request("https://my.example.com/login")),
        ),
        (response) => HttpServerResponse.toWeb(response).headers.get("content-security-policy") ?? "",
      );
      assert.include(yield* policy, "frame-src 'self';");
      assert.notInclude(yield* policy, "https://");
      yield* operation(
        Captcha.save({
          kind: "turnstile",
          places: ["signIn"],
          who: "visitors",
          siteKey: "1x00000000000000000000AA",
          secret: Redacted.make("1x0000000000000000000000000000000AA"),
        }),
      );
      assert.include(yield* policy, "script-src 'self' https://challenges.cloudflare.com;");
      assert.include(yield* policy, "frame-src 'self' https://challenges.cloudflare.com;");
      assert.notInclude(yield* policy, "hcaptcha");
    }),
  );
});
