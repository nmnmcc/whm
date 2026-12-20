/** What wsctl answers to whoever asks over HTTP, whatever listens for them: the pages and the API. */
import { Effect, Layer } from "effect";
import { HttpRouter } from "effect/http";

import { Site } from "../Site.ts";
import { Backend } from "./Backend.ts";
import * as Keeping from "./Keeping.ts";
import * as Look from "./Look.ts";
import * as Others from "./Others.ts";
import * as Pages from "./Pages.ts";
import * as Robots from "./Robots.ts";
import * as Websites from "./Websites.ts";

/** The API is one effect, which also answers the pages while they are rendered. */
const api = HttpRouter.use((router) => Effect.flatMap(Backend, ({ answer }) => router.add("*", "/api/*", answer)));

/** What is made from the database is kept for as long as that does not change. */
export const layer = Layer.mergeAll(
  Layer.mergeAll(api, Pages.layer, Robots.layer).pipe(Layer.provide(Keeping.layer)),
  Look.layer,
  Others.layer,
  Websites.layer,
);

/** Puts routes below the path that the installation has on its host. */
export const below = Layer.provide(
  Layer.effect(
    HttpRouter.HttpRouter,
    Effect.map(Effect.all([HttpRouter.HttpRouter, Site]), ([router, { url }]) => router.prefixed(url.pathname)),
  ),
);
