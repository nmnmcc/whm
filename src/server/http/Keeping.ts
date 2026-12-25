/**
 * Keeps answers, and gives them again for as long as they would come out the
 * same. What an answer depends on is never declared: `Changes` finds out which
 * tables it was made from, and an answer is made only from those parts of the
 * request that it is kept under.
 */
import { Array, Clock, Effect, Layer, Metric, MutableHashMap, MutableRef, Option, pipe, String, Struct } from "effect";
import {
  Cookies,
  Headers,
  HttpMiddleware,
  HttpPlatform,
  HttpRouter,
  HttpServerRequest,
  type HttpServerResponse,
} from "effect/http";

import { proofHeader } from "#domain/Captcha";
import type { ApiKeyId } from "#domain/Ids";

import * as Blocks from "../Blocks.ts";
import { Changes, type Evidence, longest } from "../database/Changes.ts";
import type { Database } from "../database/Database.ts";
import * as KeyUses from "../KeyUses.ts";
import { Chosen, Named } from "../Sessions.ts";

/** In bytes, of one answer and of all. The oldest goes first. */
const largest = 256 * 1024;
const room = 64 * 1024 * 1024;
/** What an answer takes besides its content and what it is kept under, about. */
const overhead = 2048;

/** The only headers that an answer may depend on. Whoever makes it does not get to see the others. */
const deciding = ["accept", "accept-language", "authorization", "cookie", proofHeader] as const;

const kinds = ["text/html", "application/json", "application/xml", "application/atom+xml"];

const answers = Metric.counter("wsctl.answers", {
  description: "Answers to requests that only read, by whether they were made or kept",
  incremental: true,
});
const kept = Metric.withAttributes(answers, { origin: "kept" });
const made = Metric.withAttributes(answers, { origin: "made" });

interface Kept {
  readonly response: HttpServerResponse.HttpServerResponse;
  readonly evidence: Evidence;
  readonly until: number;
  /** The key of the program that it was made for, which has asked again with every request for it. */
  readonly keyId: ApiKeyId | null;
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
    const services = yield* Effect.context<Database>();
    const all = MutableHashMap.empty<string, Kept>();
    const taken = MutableRef.make(0);

    const remove = (key: string) =>
      Option.map(MutableHashMap.get(all, key), ({ size }) => {
        MutableHashMap.remove(all, key);
        MutableRef.update(taken, (before) => before - size);
      });
    const keep = (key: string, answer: Omit<Kept, "size">, content: number, now: number) => {
      // Whoever asks chooses what it is kept under, and may write much into that.
      const size = overhead + 2 * key.length + content;
      remove(key);
      MutableHashMap.set(all, key, { ...answer, size });
      MutableRef.update(taken, (before) => before + size);
      for (const [oldest, { until }] of all) {
        if (MutableRef.get(taken) <= room && now < until) return;
        remove(oldest);
      }
    };

    return (httpEffect) =>
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        if (request.method !== "GET") return yield* httpEffect;

        const { headers, remoteAddress, url } = request;
        const since = yield* changes.now;
        const ip = Option.getOrElse(remoteAddress, () => "");
        const [isStaffPlace] = yield* changes.witnessed(
          since,
          Effect.provideContext(Blocks.isStaffPlace(ip), services),
        );
        // Keys of the API may be tied to networks, and staff may be. Others are answered the same wherever they are.
        const place = headers["authorization"] === undefined ? `${isStaffPlace}` : ip;
        const key = Array.join(
          [url, place, (yield* Named) ?? "", `${yield* Chosen}`, ...Array.map(deciding, (name) => headers[name] ?? "")],
          "\n",
        );

        const found = MutableHashMap.get(all, key);
        const now = clock.currentTimeMillisUnsafe();
        if (Option.isSome(found) && now < found.value.until && changes.holds(found.value.evidence)) {
          yield* Metric.update(kept, 1);
          if (found.value.keyId !== null) yield* KeyUses.show(found.value.keyId);
          yield* Effect.annotateCurrentSpan("wsctl.answer", "kept");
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
        const keyId = yield* KeyUses.shown;
        pipe(
          Option.all({ evidence, content: sizeOf(response) }),
          Option.match({
            onNone: () => remove(key),
            onSome: ({ content, evidence: seen }) =>
              keep(key, { evidence: seen, response, until: now + longest, keyId }, content, now),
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

/** The platform, which compresses an answer that is kept only once. */
export const platform = Layer.effect(
  HttpPlatform.HttpPlatform,
  Effect.map(HttpPlatform.HttpPlatform, (given) =>
    HttpPlatform.HttpPlatform.of({ ...given, compression: compressingOnce(given.compression) }),
  ),
);
