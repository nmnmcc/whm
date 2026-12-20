import { assert, describe, it } from "@effect/vitest";
import { Array, Cause, Effect, Exit, Layer, Logger, Metric, Schema, Struct } from "effect";
import { HttpEffect, HttpRouter, HttpServer } from "effect/http";
import { HttpApi, HttpApiBuilder, HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware } from "effect/http-api";
import { TestClock } from "effect/testing";

import { NotFound } from "#domain/Errors";
import { calls, measured } from "#server/Measures";
import * as Observability from "#server/Observability";

const api = HttpApi.make("test").add(
  HttpApiGroup.make("numbers")
    .add(
      HttpApiEndpoint.get("wrong", "/wrong", { success: Schema.Struct({ count: Schema.Int }) }),
      HttpApiEndpoint.get("missing", "/missing", { error: NotFound }),
    )
    .middleware(HttpApiMiddleware.ProblemDetails),
);

const numbers = HttpApiBuilder.group(api, "numbers", (handlers) =>
  handlers.handle("wrong", () => Effect.succeed({ count: 0.5 })).handle("missing", () => Effect.fail(new NotFound())),
);

/** The status of an answer, and what was logged as an error meanwhile. */
const ask = (path: string) =>
  Effect.gen(function* () {
    const logged = Array.empty<string>();
    const logger = Logger.make(({ cause, logLevel }) => {
      if (logLevel === "Error") logged.push(Cause.pretty(cause));
    });
    const answer = yield* HttpRouter.toHttpEffect(
      HttpApiBuilder.layer(api).pipe(
        Layer.provide(numbers),
        Layer.provide([HttpApiMiddleware.layerProblemDetails(), HttpServer.layerServices]),
      ),
    );
    const services = yield* Layer.build(Layer.merge(Observability.reports, Logger.layer([logger])));
    const response = yield* Effect.promise(() =>
      HttpEffect.toWebHandler(answer)(new Request(new URL(path, "http://localhost")), services),
    );
    return { status: response.status, logged };
  }).pipe(Effect.scoped);

const call = (host: string) => measured(calls, (exit) => ({ host, answered: Exit.isSuccess(exit) ? "yes" : "no" }));
const stateOf = (host: string, answered: string) =>
  Effect.map(Metric.value(Metric.withAttributes(calls, { host, answered })), Struct.pick(["count", "sum"]));

describe("Whoever runs wsctl", () => {
  it.effect("reads in the log why a request failed, but nothing of what the rules answer", () =>
    Effect.gen(function* () {
      const wrong = yield* ask("/wrong");
      assert.strictEqual(wrong.status, 500);
      assert.lengthOf(wrong.logged, 1);
      assert.include(Array.join(wrong.logged, "\n"), "count");
      assert.deepStrictEqual(yield* ask("/missing"), { status: 404, logged: [] });
    }),
  );

  it.effect("sees how long things took, by what came of them", () =>
    Effect.gen(function* () {
      yield* Effect.sleep("2 seconds").pipe(call("a.test"), Effect.forkChild);
      yield* Effect.fail("no").pipe(call("b.test"), Effect.ignore);
      yield* Effect.yieldNow;
      yield* TestClock.adjust("2 seconds");
      assert.deepStrictEqual(yield* stateOf("a.test", "yes"), { count: 1, sum: 2 });
      assert.deepStrictEqual(yield* stateOf("b.test", "no"), { count: 1, sum: 0 });
    }),
  );
});
