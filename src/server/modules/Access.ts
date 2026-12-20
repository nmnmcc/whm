/** Systems that let programs in with a token, which they give for the name and the secret of the program (OAuth 2.0). */
import { Cache, Duration, Effect, Exit, Schema } from "effect";
import { type HttpClient, HttpClientRequest } from "effect/http";

import { type Answer, exchange } from "./Http.ts";
import type { ModuleError } from "./ModuleError.ts";

/** A token as it is given. */
export const Access = Schema.Struct({
  access_token: Schema.RedactedFromValue(Schema.NonEmptyString),
  expires_in: Schema.Finite,
});

/**
 * Sends requests with a token. It is used for as long as it is valid, and a
 * minute before that a new one is fetched with `fetch`.
 */
export const authorized = <Settings>(
  client: HttpClient.HttpClient,
  fetch: (settings: Settings) => Effect.Effect<typeof Access.Type, ModuleError>,
) =>
  Effect.map(
    Cache.makeWith(fetch, {
      capacity: 10,
      timeToLive: Exit.match({
        onFailure: () => Duration.zero,
        onSuccess: ({ expires_in: seconds }) => Duration.seconds(Math.max(0, seconds - 60)),
      }),
    }),
    (tokens) =>
      Effect.fnUntraced(function* (settings: Settings, request: HttpClientRequest.HttpClientRequest) {
        const send = Effect.flatMap(Cache.get(tokens, settings), ({ access_token: token }) =>
          exchange(client, HttpClientRequest.bearerToken(request, token)),
        );
        const answer: Answer = yield* send;
        // A token can end before its time, for example with the secret.
        return answer.status === 401 ? yield* Effect.andThen(Cache.invalidate(tokens, settings), send) : answer;
      }),
  );
