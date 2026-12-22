/** Takes over a page that the server has made, in the browser. */
import { Effect, Layer, Logger, Schema } from "effect";
import { Digest } from "effect/crypto";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { KeyValueStore } from "effect/persistence";

import type { Reading, SiteView } from "#domain/Site";

import { Confirmer, confirming } from "./Confirming.ts";
import { tell } from "./Cookie.ts";
import { noticing, renewing } from "./Outdated.ts";
import { proving } from "./Proving.ts";
import { type Said, solver } from "./Widgets.ts";

/** What the server has put into the page under a name. It is as whole as the page is. */
export const embedded = <A, I>(id: string, schema: Schema.Codec<A, I>) =>
  Effect.orDie(
    Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.toCodecJson(schema)))(
      document.querySelector(`script#${id}`)?.textContent,
    ),
  );

/** The element whose content is taken over. */
export const container = Effect.orDie(Effect.fromNullishOr(document.querySelector("#app")));

/** The path below which the installation has everything. */
export const baseOf = ({ url }: SiteView): string => new URL(url).pathname;

/**
 * Calls the API of the installation, which is below `base`. Only the end of a
 * session makes it answer 401. The server then knows best where to go on, so
 * that the page is asked for again. Where wsctl wants to know that a person is
 * there, the puzzle is solved and the request sent again, and so it is where
 * whoever is signed in has to show first that it is them.
 */
export const http = (base: string, said: Said) =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const { ask } = yield* Confirmer;
      return client.pipe(
        confirming(ask),
        proving(yield* solver(said)),
        HttpClient.mapRequest(HttpClientRequest.prependUrl(base)),
        noticing,
        HttpClient.tap(({ status }) => (status === 401 ? Effect.sync(() => window.location.reload()) : Effect.void)),
      );
    }),
  ).pipe(Layer.provide([FetchHttpClient.layer, Digest.layerWebCrypto]));

/** What goes wrong stands in the console as what it is, where browsers and tests look for it. */
export const logging = Logger.layer([Logger.withLeveledConsole(Logger.formatSimple)]);

/** What the browser keeps for this site. If it must not keep anything, that lasts as long as the page is open. */
export const storage = KeyValueStore.layerStorage(() => window.localStorage).pipe(
  Layer.catchCause(() => KeyValueStore.layerMemory),
);

/**
 * After an update, the next page is asked for as a whole. The server keeps the
 * scripts of the version that is open here for a while. Once it does not have
 * them any more, the page is asked for again. If that one does not get its
 * scripts either, it says so and is not asked for again.
 */
export const replaceWhenOutdated = ({ adopted }: { readonly adopted: Effect.Effect<void> }) =>
  Effect.gen(function* () {
    yield* adopted;
    yield* Effect.sync(() => window.addEventListener("vite:preloadError", () => window.location.reload()));
    yield* Effect.forkScoped(renewing);
  });

/**
 * Tells the server what time it is here, for whoever has not chosen a time zone. A page that the server made in the
 * time of the operator, before it knew this one, is asked for again, so that no page shows times of two places. That
 * happens once in a session: where the server never sees the cookie, as in the demo, a page stays as it came.
 */
export const isInOwnTime = ({ isOwnTime, timeZone: shown }: Reading) =>
  Effect.gen(function* () {
    const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
    yield* tell("timeZone", timeZone);
    if (isOwnTime || timeZone === shown) return true;
    return yield* Effect.gen(function* () {
      const kept = yield* KeyValueStore.KeyValueStore;
      const wasAsked = yield* kept.has(askedAgain);
      yield* kept.set(askedAgain, timeZone);
      return wasAsked;
    }).pipe(
      // oxlint-disable-next-line effecttsgo/strict-effect-provide -- This is asked before the page starts, and the store is needed for nothing else.
      Effect.provide(KeyValueStore.layerStorage(() => window.sessionStorage)),
      // A browser that keeps nothing for a session would ask again and again.
      Effect.catchCause(() => Effect.succeed(true)),
    );
  });

const askedAgain = "wsctl_asked_again_in_own_time";

/** Asks for the page again, as it is. */
export const askAgain = Effect.sync(() => window.location.reload());
