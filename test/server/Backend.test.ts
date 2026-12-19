import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Schema, String, Struct } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import * as Backend from "#server/http/Backend";

import * as World from "../support/world.ts";

/** Answers with the status that the path names. */
const answer = Effect.gen(function* () {
  const { url } = yield* HttpServerRequest.HttpServerRequest;
  const status = yield* Schema.decodeEffect(Schema.FiniteFromString)(String.slice(1)(url));
  return HttpServerResponse.empty({ status });
}).pipe(Effect.orDie);

const services = Layer.provideMerge(Layer.succeed(Backend.Backend, { answer }), World.layer);

/** The status of a page that gets these answers. */
const statusOf = (...answers: ReadonlyArray<number>) =>
  Effect.gen(function* () {
    const client = yield* Backend.client;
    const request = HttpServerRequest.fromWeb(new Request("http://localhost/"));
    const page = Effect.forEach(answers, (status) => client.get(`/${status}`));
    return yield* Backend.inTheNameOf(request, page);
  }).pipe(Effect.scoped, Effect.map(Struct.get("status")));

layer(services)("A page", (test) => {
  test.effect("has the status of what went worst", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* statusOf(200, 200), 200);
      assert.strictEqual(yield* statusOf(200, 403, 404), 404);
    }),
  );

  test.effect("is in order if the rules do not allow something at the moment", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* statusOf(200, 409), 200);
      assert.strictEqual(yield* statusOf(409, 404), 404);
    }),
  );
});
