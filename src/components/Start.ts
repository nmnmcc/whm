/** Takes over a page that the server has made, in the browser. */
import { Effect, Layer, Logger, Schema } from "effect";
import { Digest } from "effect/crypto";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { KeyValueStore } from "effect/persistence";

import type { SiteView } from "#domain/Site";

import { tell } from "./Cookie.ts";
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
 * there, the puzzle is solved and the request sent again.
 */
export const http = (base: string, said: Said) =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      return client.pipe(
        proving(yield* solver(said)),
        HttpClient.mapRequest(HttpClientRequest.prependUrl(base)),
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
 * After an update, the server no longer has the scripts of the version that is
 * open here. It has the next page as a whole, which is then asked for. If that
 * one does not get its scripts either, it says so and is not asked for again.
 */
export const replaceWhenOutdated = ({ adopted }: { readonly adopted: Effect.Effect<void> }) =>
  Effect.andThen(
    adopted,
    Effect.sync(() => window.addEventListener("vite:preloadError", () => window.location.reload())),
  );

/** Tells the server what time it is here, for whoever has not chosen a time zone. */
export const tellTimeZone = Effect.suspend(() => {
  const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
  return tell("wsctl_time_zone", timeZone);
});
