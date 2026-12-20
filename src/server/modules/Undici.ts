/** The clients that drivers speak through, on the network. */
import { NodeHttpClient } from "@effect/platform-node";
import { Context, Effect, Layer } from "effect";
import { HttpClient } from "effect/http";

import { beyond } from "../database/Changes.ts";
import { Http } from "./Http.ts";

// Fresh, as a client that was built before for another purpose would otherwise stand in for both.
const clientOf = (rejectUnauthorized: boolean) =>
  Effect.map(
    Layer.build(Layer.fresh(NodeHttpClient.layerUndiciOptions({ connect: { rejectUnauthorized } }))),
    (services) =>
      HttpClient.mapRequestEffect(Context.get(services, HttpClient.HttpClient), (request) =>
        Effect.as(beyond, request),
      ),
  );

export const layer = Layer.effect(
  Http,
  Effect.gen(function* () {
    return Http.of({ verifying: yield* clientOf(true), trusting: yield* clientOf(false) });
  }),
);
