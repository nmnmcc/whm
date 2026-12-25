/**
 * Everything that answers over HTTP: the pages, the API, the files for browsers, and whoever looks whether wsctl is
 * well.
 */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect listens on a server of Node's.
import { createServer } from "node:http";

import { NodeHttpServer } from "@effect/platform-node";
import { ByteSize, Config, Effect, flow, Layer } from "effect";
import { HttpEffect, HttpIncomingMessage, HttpMiddleware, HttpRouter, HttpServerResponse } from "effect/http";

import { buildHeader } from "#domain/Build";

import { Changes } from "../database/Changes.ts";
import { Database } from "../database/Database.ts";
import { currencies } from "../database/schema/index.ts";
import { begin, requests } from "../Measures.ts";
import { Site } from "../Site.ts";
import * as Variables from "../Variables.ts";
import * as Answers from "./Answers.ts";
import * as Assets from "./Assets.ts";
import { Backend } from "./Backend.ts";
import * as Blocking from "./Blocking.ts";
import * as Contract from "./Contract.ts";
import * as Keeping from "./Keeping.ts";
import { nobody, policy } from "./Policy.ts";
import { routing, traced } from "./Protocol.ts";
import * as Websites from "./Websites.ts";

/** Says whether wsctl can work, which it cannot without its database. */
const health = HttpRouter.add(
  "GET",
  "/healthz",
  Database.use(({ read }) => read.select({ code: currencies.code }).from(currencies).limit(1)).pipe(
    Effect.as(HttpServerResponse.text("ok")),
    Effect.catchCause((cause) =>
      Effect.as(Effect.logError("The database does not answer", cause), HttpServerResponse.empty({ status: 503 })),
    ),
  ),
);

/** Headers with which browsers protect people. An answer that says otherwise for itself keeps its own. */
const guarded = HttpRouter.middleware(
  Effect.gen(function* () {
    const { build, vite } = yield* Assets.Assets;
    const { url } = yield* Site;
    const headers = {
      // Pages say for themselves what they may load more.
      "content-security-policy": policy(vite, nobody),
      "cross-origin-opener-policy": "same-origin",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-content-type-options": "nosniff",
      ...(url.protocol === "https:" ? { "strict-transport-security": "max-age=31536000" } : {}),
      ...(build === null ? {} : { [buildHeader]: build }),
    };
    return (httpEffect) =>
      Effect.map(httpEffect, (response) =>
        HttpServerResponse.setHeaders(response, { ...headers, ...response.headers }),
      );
  }),
).layer;

/** Nothing that people write is longer. Files have a limit of their own. */
const largestBody = Layer.succeed(HttpIncomingMessage.MaxBodySize, ByteSize.mebibytes(2));

const here = NodeHttpServer.layerConfig(createServer, {
  host: Variables.host.config,
  port: Variables.port.config,
  /** How long requests may take that are not answered when wsctl ends. */
  gracefulShutdownTimeout: Config.succeed("10 seconds"),
});

/** In bytes. What fits into a few packets arrives no sooner if it is smaller. */
const worthCompressing = 4096;

const compressed = HttpRouter.middleware(HttpMiddleware.compression({ minSize: worthCompressing }), { global: true });

/** Measures how long everyone waits for an answer. */
const timed = HttpMiddleware.make((httpEffect) =>
  Effect.flatMap(begin(requests), (end) =>
    Effect.andThen(
      HttpEffect.appendPreResponseHandler(({ method }, response) =>
        Effect.as(end({ "http.request.method": method, "http.response.status_code": `${response.status}` }), response),
      ),
      httpEffect,
    ),
  ),
);

const others = Layer.mergeAll(health, Assets.files, Contract.layer.pipe(Layer.provide(Blocking.layer)));

const routes = Answers.below(Layer.merge(Answers.layer, others).pipe(Layer.provide(guarded))).pipe(
  Layer.provide([compressed, Websites.shared]),
);

export const layer = Layer.unwrap(
  Effect.map(Variables.trustedProxies.config, (trustedProxies) =>
    HttpRouter.serve(routes, {
      routerConfig: routing,
      middleware: flow(HttpMiddleware.xForwardedHeaders({ trustedProxies }), timed, traced),
    }),
  ),
).pipe(
  Layer.provide([Keeping.platform, largestBody]),
  Layer.provide([here, Assets.Assets.layer, Backend.layer, Changes.layer]),
  Layer.provide(NodeHttpServer.layerHttpServices),
);
