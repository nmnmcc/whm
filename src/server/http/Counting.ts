/** Counts what programs ask for with their keys, whether the answers are made or kept. */
import { DateTime, Duration, Effect, MutableRef } from "effect";
import { HttpRouter } from "effect/http";

import type { ApiKeyId } from "#domain/Ids";

import { KeyUses, Shown } from "../KeyUses.ts";
import { address } from "./Access.ts";

export const layer = HttpRouter.middleware(
  Effect.map(
    KeyUses,
    ({ count }) =>
      (httpEffect) =>
        Effect.gen(function* () {
          const shown = MutableRef.make<ApiKeyId | null>(null);
          const [took, response] = yield* Effect.timed(Effect.provideService(httpEffect, Shown, shown));
          const id = MutableRef.get(shown);
          if (id !== null) {
            const use = { at: yield* DateTime.now, from: yield* address, status: response.status };
            yield* count(id, use, Math.round(Duration.toMillis(took)));
          }
          return response;
        }),
  ),
).layer;
