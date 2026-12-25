/**
 * Says with every request how long ago somebody last did something in this window. Pages also ask for what is new while
 * nobody is there, and a session whose page stays open would never end otherwise.
 */
import { Clock, Effect } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";

import { idleHeader } from "#domain/api/Access";

/** All with which people scroll is among them. A page also scrolls by itself, which is no sign of anybody. */
const signs = ["keydown", "pointerdown", "pointermove", "touchmove", "wheel"];

/** Has a client say so. The time counts from the opening of the page. */
export const telling = Effect.gen(function* () {
  const clock = yield* Clock.Clock;
  let last = clock.currentTimeMillisUnsafe();
  // It is noted within the event itself, so that whatever is asked for after it knows of it.
  const listening = yield* Effect.acquireRelease(
    Effect.sync(() => new AbortController()),
    (controller) => Effect.sync(() => controller.abort()),
  );
  yield* Effect.sync(() => {
    for (const sign of signs) {
      window.addEventListener(sign, () => (last = clock.currentTimeMillisUnsafe()), {
        passive: true,
        capture: true,
        signal: listening.signal,
      });
    }
  });
  return HttpClient.mapRequest((request: HttpClientRequest.HttpClientRequest) => {
    // Somebody may set the clock of their computer back.
    const passed = Math.max(0, clock.currentTimeMillisUnsafe() - last);
    return HttpClientRequest.setHeader(request, idleHeader, `${Math.floor(passed / 1000)}`);
  });
});
