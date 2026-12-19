/** Everything that answers over HTTP: the pages, the API, the files for browsers, and whoever looks whether whm is well. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect listens on a server of Node's.
import { createServer } from "node:http";

import { NodeHttpServer } from "@effect/platform-node";
import { Array, ByteSize, Config, Effect, flow, Layer, pipe, Record, Schema } from "effect";
import { HttpIncomingMessage, HttpMiddleware, HttpRouter, HttpServerResponse } from "effect/http";

import { Database } from "../database/Database.ts";
import { currencies } from "../database/schema/index.ts";
import { Site } from "../Site.ts";
import * as Assets from "./Assets.ts";
import { Backend } from "./Backend.ts";
import * as Icon from "./Icon.ts";
import * as Pages from "./Pages.ts";

/** Says whether whm can work, which it cannot without its database. */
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

/** What a page may load and do. Only what comes from the site itself, and nothing that is written into the page. */
const policy = (vite: URL | null): string => {
  const own = vite === null ? "'self'" : `'self' ${vite.origin}`;
  const directives = {
    "default-src": "'none'",
    "script-src": own,
    // Vite puts styles into the page when one of them is edited.
    "style-src": vite === null ? own : `${own} 'unsafe-inline'`,
    "style-src-attr": "'unsafe-inline'",
    "img-src": own,
    "font-src": own,
    "connect-src": vite === null ? own : `${own} ws://${vite.host}`,
    "form-action": "'self'",
    "frame-ancestors": "'none'",
    "base-uri": "'none'",
  };
  return pipe(
    Record.toEntries(directives),
    Array.map(([name, sources]) => `${name} ${sources}`),
    Array.join("; "),
  );
};

/** Headers with which browsers protect people. An answer that says otherwise for itself keeps its own. */
const guarded = HttpRouter.middleware(
  Effect.gen(function* () {
    const { vite } = yield* Assets.Assets;
    const { url } = yield* Site;
    const headers = {
      "content-security-policy": policy(vite),
      "cross-origin-opener-policy": "same-origin",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-content-type-options": "nosniff",
      ...(url.protocol === "https:" ? { "strict-transport-security": "max-age=31536000" } : {}),
    };
    return (httpEffect) =>
      Effect.map(httpEffect, (response) =>
        HttpServerResponse.setHeaders(response, { ...headers, ...response.headers }),
      );
  }),
  { global: true },
);

/** Nothing that people write is longer. Files have a limit of their own. */
const largestBody = ByteSize.mebibytes(2);

const here = NodeHttpServer.layerConfig(createServer, {
  host: Config.String("WHM_HOST").pipe(Config.withDefault("127.0.0.1")),
  port: Config.Port("WHM_PORT").pipe(Config.withDefault(8080)),
  /** How long requests may take that are not answered when whm ends. */
  gracefulShutdownTimeout: Config.succeed("10 seconds"),
});

/**
 * `WHM_TRUSTED_PROXIES` lists the networks of the proxies before whm, such as
 * `10.0.0.0/8`. Only they are believed when they say for whom they ask.
 */
const proxies = Config.Array(Schema.IpNetworkFromString, "WHM_TRUSTED_PROXIES").pipe(Config.withDefault([]));

/** The API is one effect, which also answers the pages while they are rendered. */
const api = HttpRouter.use((router) => Effect.flatMap(Backend, ({ answer }) => router.add("*", "/api/*", answer)));

/** Compresses what browsers get, and reads no more of a request than anyone writes. */
const frugal = HttpRouter.middleware(
  flow(HttpMiddleware.compression(), Effect.provideService(HttpIncomingMessage.MaxBodySize, largestBody)),
  { global: true },
);

const routes = Layer.mergeAll(health, api, Assets.files, Icon.layer, Pages.layer).pipe(
  Layer.provide([guarded, frugal]),
);

export const layer = Layer.unwrap(
  Effect.map(proxies, (trustedProxies) =>
    HttpRouter.serve(routes, { middleware: HttpMiddleware.xForwardedHeaders({ trustedProxies }) }),
  ),
).pipe(Layer.provide([here, Assets.Assets.layer, Backend.layer]), Layer.provide(NodeHttpServer.layerHttpServices));
