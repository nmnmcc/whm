/**
 * Says with every request how long ago somebody last did something in this window. Pages also ask for what is new while
 * nobody is there, and a session whose page stays open would never end otherwise.
 */
import { Array, Clock, Effect, Ref, Stream } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";

import { idleHeader } from "#domain/api/Access";

/** All with which people scroll is among them. A page also scrolls by itself, which is no sign of anybody. */
const signs = ["keydown", "pointerdown", "pointermove", "touchmove", "wheel"];

/** Has a client say so. The time counts from the opening of the page. */
export const telling = Effect.gen(function* () {
  const last = yield* Ref.make(yield* Clock.currentTimeMillis);
  yield* Stream.mergeAll(
    Array.map(signs, (sign) => Stream.fromEventListener(window, sign, { passive: true, capture: true })),
    { concurrency: "unbounded" },
  ).pipe(
    Stream.runForEach(() => Effect.flatMap(Clock.currentTimeMillis, (now) => Ref.set(last, now))),
    Effect.forkScoped,
  );
  return HttpClient.mapRequestEffect((request: HttpClientRequest.HttpClientRequest) =>
    Effect.gen(function* () {
      // Somebody may set the clock of their computer back.
      const passed = Math.max(0, (yield* Clock.currentTimeMillis) - (yield* Ref.get(last)));
      return HttpClientRequest.setHeader(request, idleHeader, `${Math.floor(passed / 1000)}`);
    }),
  );
});
