/** The visitors: they ask for pages as fast as they get them, and look whether each is the right one. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect has nothing that unpacks an answer.
import { gunzipSync } from "node:zlib";

// Effect's own client needs almost twice the time for a request. The visitors would then be busy before wsctl is.
import Undici from "@effect/platform-node/Undici";
import { Array, Clock, Effect, Number, Order } from "effect";

import type { Page } from "./Side.ts";
import { Spoiled } from "./Spoiled.ts";
import type { Visit } from "./Tests.ts";

const accepted = { "accept-encoding": "gzip", "accept-language": "en" };

/** Lets so many visitors go through the visits together until the time is up, and answers how it went. */
export const visiting = Effect.fn("Visitors.visiting")(function* ({
  seconds,
  urls,
  visitors,
  visits,
}: {
  readonly urls: Array.NonEmptyReadonlyArray<string>;
  readonly visits: Iterable<Visit>;
  readonly visitors: number;
  readonly seconds: number;
}) {
  const clock = yield* Clock.Clock;
  /** In milliseconds. */
  const now = () => globalThis.Number(clock.monotonicTimeNanosUnsafe()) / 1e6;
  const pools = yield* Effect.forEach(urls, (url) =>
    Effect.acquireRelease(
      Effect.sync(() => new Undici.Pool(url, { connections: visitors })),
      (pool) => Effect.promise(() => pool.destroy()),
    ),
  );

  let seen: { readonly page: Page; readonly body: Buffer } | undefined;
  /** An answer that is the same as the last one for the page, byte for byte, need not be unpacked to be looked at. */
  const isRight = (page: Page, body: Buffer, text: () => Buffer) => {
    if (seen?.page === page && seen.body.equals(body)) return true;
    seen = { page, body };
    return text().includes(page.about);
  };

  const coming = visits[Symbol.iterator]();
  const times: Array<number> = [];
  const sizes: Array<number> = [];
  const begin = now();
  const visit = Effect.gen(function* () {
    const asked = now();
    if (asked - begin >= seconds * 1000) return false;
    const { done, value } = coming.next();
    if (done === true) return false;
    const { headers, page, visitor } = value;
    const pool = Array.getUnsafe(pools, visitor % pools.length);
    const spoiled = (what: string) => new Spoiled({ reason: `${page.path}, which is about "${page.about}", ${what}.` });
    const answer = yield* Effect.tryPromise({
      try: () => pool.request({ method: "GET", path: page.path, headers: { ...accepted, ...headers } }),
      catch: (cause) => spoiled(`was not answered: ${globalThis.String(cause)}`),
    });
    const body = Buffer.from(
      yield* Effect.tryPromise({
        try: () => answer.body.arrayBuffer(),
        catch: (cause) => spoiled(`broke off: ${globalThis.String(cause)}`),
      }),
    );
    times.push(now() - asked);
    sizes.push(body.length);
    const text = () => (answer.headers["content-encoding"] === "gzip" ? gunzipSync(body) : body);
    if (answer.statusCode === 200 && isRight(page, body, text)) return true;
    return yield* spoiled(
      `was answered with ${answer.statusCode} and what begins with:\n${text().toString("utf8", 0, 1000)}\n`,
    );
  });
  yield* Effect.forEach(Array.range(1, visitors), () => Effect.repeat(visit, { while: (goesOn) => goesOn }), {
    concurrency: "unbounded",
    discard: true,
  });
  const took = now() - begin;

  const sorted = Array.sort(times, Order.Number);
  const longest = (share: number) => Array.getUnsafe(sorted, Math.floor(sorted.length * share));
  return {
    answers: times.length,
    perSecond: (times.length * 1000) / took,
    p50: longest(0.5),
    p99: longest(0.99),
    bytes: Number.sumAll(sizes) / sizes.length,
  };
}, Effect.scoped);
