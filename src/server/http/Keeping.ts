/**
 * Keeps answers, and gives them again for as long as they would come out the
 * same. What an answer depends on is never declared: `Changes` finds out which
 * tables it was made from, and an answer is made only from those parts of the
 * request that it is kept under.
 */
import { Array, Clock, Effect, flow, Metric, MutableHashMap, MutableRef, Option, pipe, String, Struct } from "effect";
import {
  Cookies,
  Headers,
  HttpMiddleware,
  HttpPlatform,
  HttpRouter,
  HttpServerRequest,
  type HttpServerResponse,
} from "effect/http";

import { Changes, type Evidence, longest } from "../database/Changes.ts";

/** In bytes, of one answer and of all. The oldest goes first. */
const largest = 256 * 1024;
const room = 64 * 1024 * 1024;

/** The only headers that an answer may depend on. Whoever makes it does not get to see the others. */
const deciding = ["accept", "accept-language", "authorization", "cookie"] as const;

const kinds = ["text/html", "application/json"];

const answers = Metric.counter("whm.answers", {
  description: "Answers to requests that only read, by whether they were made or kept",
  incremental: true,
});
const kept = Metric.withAttributes(answers, { origin: "kept" });
const made = Metric.withAttributes(answers, { origin: "made" });

interface Kept {
  readonly response: HttpServerResponse.HttpServerResponse;
  readonly evidence: Evidence;
  readonly until: number;
  readonly size: number;
}

/** The size of an answer that can be given to whoever asks for the same. One that sets a cookie is for one reader. */
const sizeOf = ({ body, cookies, headers, status }: HttpServerResponse.HttpServerResponse): Option.Option<number> =>
  status === 200 &&
  body._tag === "Uint8Array" &&
  body.contentLength <= largest &&
  Cookies.isEmpty(cookies) &&
  Array.some(kinds, (kind) => String.startsWith(kind)(headers["content-type"] ?? body.contentType))
    ? Option.some(body.contentLength)
    : Option.none();

export const layer = HttpRouter.middleware(
  Effect.gen(function* () {
    const changes = yield* Changes;
    const clock = yield* Clock.Clock;
    const all = MutableHashMap.empty<string, Kept>();
    const taken = MutableRef.make(0);

    const remove = (key: string) =>
      Option.map(MutableHashMap.get(all, key), ({ size }) => {
        MutableHashMap.remove(all, key);
        MutableRef.update(taken, (before) => before - size);
      });
    const keep = (key: string, one: Kept) => {
      remove(key);
      MutableHashMap.set(all, key, one);
      MutableRef.update(taken, (before) => before + one.size);
      for (const [oldest] of all) {
        if (MutableRef.get(taken) <= room) return;
        remove(oldest);
      }
    };

    return (httpEffect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        if (request.method !== "GET") return yield* httpEffect;

        const { headers, remoteAddress, url } = request;
        // Keys of the API may be tied to networks. Others are answered the same wherever they are.
        const address = headers["authorization"] === undefined ? "" : Option.getOrElse(remoteAddress, () => "");
        const key = Array.join([url, address, ...Array.map(deciding, (name) => headers[name] ?? "")], "\n");

        const since = yield* changes.now;
        const found = MutableHashMap.get(all, key);
        const now = clock.currentTimeMillisUnsafe();
        if (Option.isSome(found) && now < found.value.until && changes.holds(found.value.evidence)) {
          yield* Metric.update(kept, 1);
          yield* Effect.annotateCurrentSpan("whm.answer", "kept");
          return yield* HttpMiddleware.withLoggerDisabled(Effect.succeed(found.value.response));
        }

        yield* Metric.update(made, 1);
        const asked = request.modify({
          headers: Headers.fromInput(Struct.pick(headers, deciding)),
        });
        const [response, evidence] = yield* changes.witnessed(
          since,
          Effect.provideService(httpEffect, HttpServerRequest.HttpServerRequest, asked),
        );
        pipe(
          Option.all({ evidence, size: sizeOf(response) }),
          Option.match({
            onNone: () => remove(key),
            onSome: (one) => keep(key, { ...one, response, until: now + longest }),
          }),
        );
        return response;
      });
  }),
).layer;

/** Compresses an answer only the first time that it is given. */
const compressingOnce = ({ algorithms, compressResponse }: HttpPlatform.Compression): HttpPlatform.Compression => {
  const smaller = new WeakMap<
    HttpServerResponse.HttpServerResponse,
    Partial<Record<HttpPlatform.CompressionAlgorithm, HttpServerResponse.HttpServerResponse>>
  >();
  return {
    algorithms,
    compressResponse: (response, algorithm, options) =>
      Effect.suspend(() => {
        const before = smaller.get(response)?.[algorithm];
        if (before !== undefined) return Effect.succeed(before);
        return Effect.tap(compressResponse(response, algorithm, options), (after) =>
          Effect.sync(() => {
            if (after.body._tag === "Uint8Array")
              smaller.set(response, { ...smaller.get(response), [algorithm]: after });
          }),
        );
      }),
  };
};

/** In bytes. What fits into a few packets arrives no sooner if it is smaller. */
const worthwhile = 4096;

/** Compresses what browsers get. */
export const compression = Effect.map(HttpPlatform.HttpPlatform, (platform) =>
  flow(
    HttpMiddleware.compression({ minSize: worthwhile }),
    Effect.provideService(HttpPlatform.HttpPlatform, {
      ...platform,
      compression: compressingOnce(platform.compression),
    }),
  ),
);
