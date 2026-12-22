/**
 * Calls wsctl from other programs. It has every call of the contract with its
 * types, sends again what did not arrive without anything being done twice,
 * and solves the puzzle where wsctl wants to be sure that nobody floods it.
 */
import { Context, Effect, Predicate, type Redacted, Schedule, String } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { HttpApiClient } from "effect/http-api";

import { proving, work } from "#components/Proving";
import { Api } from "#domain/api/Api";

/** Every call, by its group and its name, as the reference has them. */
export type Client = HttpApiClient.ForApi<typeof Api>;

/** Where wsctl is, and as whom to call it. */
export interface Options {
  /** What `WSCTL_URL` says there. */
  readonly url: string | URL;
  /** A key of the API. Without one, only what is open to everybody can be called. */
  readonly key?: Redacted.Redacted | undefined;
}

/** What the caller itself knows a call by, if it does. */
const OwnKey = Context.Reference<string | null>("wsctl/client/OwnKey", { defaultValue: () => null });

/**
 * Has wsctl do a call once, however often a program makes it with this key,
 * even if the program was stopped in between. The number of an order in your
 * shop is a good key for the invoice that belongs to it. A call without a key
 * of yours gets a new one.
 */
export const once = (key: string) => Effect.provideService(OwnKey, key);

const repeatable = "idempotency-key";

/** Shows the key to the part of wsctl that knows it, and has each change done once. */
const asStaff = (key: Redacted.Redacted, newKey: Effect.Effect<string>) =>
  HttpClient.mapRequestEffect((request) => {
    if (!String.startsWith("/api/staff/")(request.url)) return Effect.succeed(request);
    const known = HttpClientRequest.bearerToken(request, key);
    return request.method === "POST"
      ? Effect.map(
          Effect.filterOrElse(OwnKey, Predicate.isNotNull, () => newKey),
          (id) => HttpClientRequest.setHeader(known, repeatable, id),
        )
      : Effect.succeed(known);
  });

const isRepeatable = ({ headers, method }: HttpClientRequest.HttpClientRequest): boolean =>
  method !== "POST" || headers[repeatable] !== undefined;

/** Whoever has to wait for longer than a minute learns that, and decides for themselves. */
const patience = {
  times: 4,
  schedule: Schedule.exponential("250 millis").pipe(
    Schedule.jittered,
    Schedule.while(HttpClient.retryAfterAtMost("1 minute")),
  ),
};

/** Sends again what got no answer, or none but that it goes later, if it can be done twice. */
const patiently = (client: HttpClient.HttpClient): HttpClient.HttpClient => {
  const patient = HttpClient.retryTransient(client, patience);
  return HttpClient.transform(client, (sent, request) => (isRepeatable(request) ? patient.execute(request) : sent));
};

/** wsctl gives its own puzzles to programs. Those of other services are for people. */
const solving = (digest: Digest.Digest["Service"]) =>
  proving((puzzle) => (puzzle._tag === "Work" ? Effect.asSome(work(digest)(puzzle)) : Effect.succeedNone));

/** A client that sends with `fetch`. */
export const make = ({ key, url }: Options): Effect.Effect<Client> =>
  Effect.gen(function* () {
    const { uuidV4 } = yield* SecureRandom.SecureRandom;
    const client = (yield* HttpClient.HttpClient).pipe(patiently, solving(yield* Digest.Digest));
    return yield* HttpApiClient.makeWith(Api, {
      httpClient: (key === undefined ? client : asStaff(key, uuidV4())(client)).pipe(
        HttpClient.mapRequest(HttpClientRequest.prependUrl(`${url}`)),
      ),
    });
  }).pipe(Effect.provide([FetchHttpClient.layer, Digest.layerWebCrypto, SecureRandom.layerWebCrypto]));
