/** Whoever reads the log gets in nowhere with it. */
import { assert, layer } from "@effect/vitest";
import {
  Array,
  Context,
  Effect,
  Function,
  Layer,
  Logger,
  pipe,
  Predicate,
  Record,
  References,
  type Scope,
  String,
} from "effect";
import { HttpEffect, HttpMiddleware, HttpRouter, HttpServer, type HttpServerRequest } from "effect/http";
import { HttpApi } from "effect/http-api";

import { CustomerRoute } from "#customer/routes";
import { Api } from "#domain/api/Api";
import { Assets } from "#server/http/Assets";
import { Backend } from "#server/http/Backend";
import * as Gateways from "#server/http/Gateways";
import * as MethodLinks from "#server/http/MethodLinks";
import * as Pages from "#server/http/Pages";
import * as PaymentLinks from "#server/http/PaymentLinks";
import { routing } from "#server/http/Protocol";
import { StaffRoute } from "#staff/routes";

import * as World from "../support/world.ts";

const services = Layer.merge(Backend.layer, Assets.none).pipe(
  Layer.provideMerge(HttpServer.layerServices),
  Layer.provideMerge(Layer.effectDiscard(World.setRules({}))),
  Layer.provideMerge(World.layer),
);

interface Place {
  readonly method: string;
  readonly path: string;
}

const endpoints = Array.empty<Place>();
HttpApi.reflect(Api, {
  onGroup: Function.constVoid,
  onEndpoint: ({ endpoint: { method, path } }) => void endpoints.push({ method, path }),
});

/** A page is asked for, and a browser without scripts sends its form there. */
const pages = pipe(
  [...Record.values(CustomerRoute.routes), ...Record.values(StaffRoute.routes)],
  Array.flatMap(({ path }) => [
    { method: "GET", path },
    { method: "GET", path: `${path}/` },
    { method: "GET", path: `${path}/more` },
    { method: "POST", path },
  ]),
);

/** One as short as a random token, and one as long as what is sealed for a link: who it is for, and until when. */
const secrets = ["hush-hush-hush", String.repeat(40)("hush-")];

layer(services)("The log", (test) => {
  test.effect("never says of an address what lets in whoever knows it", () =>
    Effect.gen(function* () {
      const api = HttpRouter.use((router) =>
        Effect.flatMap(Backend, ({ answer }) => router.add("*", "/api/*", answer)),
      );
      const answer = yield* HttpRouter.toHttpEffect(Layer.merge(Pages.layer, api)).pipe(
        Effect.provideService(HttpRouter.RouterConfig, routing),
      );
      type Requested = HttpServerRequest.HttpServerRequest | Scope.Scope;
      const context = yield* Effect.context<Exclude<Effect.Services<typeof answer>, Requested>>();
      const handler = HttpEffect.toWebHandler(
        Effect.updateContext(answer, (request: Context.Context<Requested>) => Context.merge(context, request)),
        HttpMiddleware.logger,
      );
      const logged = Array.empty<string>();
      const logger = Logger.make(({ fiber }) => {
        const { "http.method": method, "http.url": url } = fiber.getRef(References.CurrentLogAnnotations);
        if (Predicate.isString(method) && Predicate.isString(url)) logged.push(`${method} ${url}`);
      });
      const logging = yield* Layer.build(Logger.layer([logger]));

      const places = Array.filter(
        [...endpoints, ...Gateways.routes, ...MethodLinks.routes, ...PaymentLinks.routes, ...pages],
        ({ path }) => String.includes(":token")(path),
      );
      const saidOf = Effect.fnUntraced(function* ({ method, path }: Place, secret: string) {
        const shown = pipe(path, String.replace(":token", secret), String.replaceAll(/:\w+/gu, "other"));
        logged.length = 0;
        yield* Effect.promise(() => handler(new Request(`https://my.example.com${shown}`, { method }), logging));
        return { method, path, logged: Array.copy(logged), isSaid: Array.some(logged, String.includes(secret)) };
      });
      const said = yield* Effect.forEach(Array.cartesian(places, secrets), ([place, secret]) => saidOf(place, secret));
      assert.isAbove(said.length, 100);
      assert.deepStrictEqual(
        Array.filter(said, (one) => one.logged.length !== 1 || one.isSaid),
        [],
      );
    }),
  );
});
