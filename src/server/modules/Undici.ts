/** The clients that drivers speak through, on the network. */
import { NodeHttpClient } from "@effect/platform-node";
import type { Agent } from "@effect/platform-node/Undici";
import { Context, Effect, Layer } from "effect";
import { HttpClient } from "effect/http";

import { beyond } from "../database/Changes.ts";
import { Reach } from "../security/Reach.ts";
import { connector } from "./Guard.ts";
import { Http } from "./Http.ts";

/** A client with connections of its own, fresh as one that was built before would otherwise stand in for it. */
export const clientOf = (connect: NonNullable<Agent.Options["connect"]>) =>
  Effect.map(Layer.build(Layer.fresh(NodeHttpClient.layerUndiciOptions({ connect }))), (services) =>
    HttpClient.mapRequestEffect(Context.get(services, HttpClient.HttpClient), (request) => Effect.as(beyond, request)),
  );

export const layer = Layer.effect(
  Http,
  Effect.gen(function* () {
    const { admits } = yield* Reach;
    return Http.of({
      verifying: yield* clientOf({ rejectUnauthorized: true }),
      trusting: yield* clientOf({ rejectUnauthorized: false }),
      outward: yield* clientOf(connector(admits)),
    });
  }),
);
