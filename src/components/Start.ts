/** Takes over a page that the server has made, in the browser. */
import { Effect, Layer, Schema } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";

/** What the server has put into the page under a name. It is as whole as the page is. */
export const embedded = <A, I>(id: string, schema: Schema.Codec<A, I>) =>
  Effect.orDie(
    Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.toCodecJson(schema)))(
      document.querySelector(`script#${id}`)?.textContent,
    ),
  );

/** The element whose content is taken over. */
export const container = Effect.orDie(Effect.fromNullishOr(document.querySelector("#app")));

/**
 * Only the end of a session makes the API answer 401. The server then knows
 * best where to go on, so that the page is asked for again.
 */
export const http = Layer.effect(
  HttpClient.HttpClient,
  Effect.map(
    HttpClient.HttpClient,
    HttpClient.tap(({ status }) => (status === 401 ? Effect.sync(() => window.location.reload()) : Effect.void)),
  ),
).pipe(Layer.provide(FetchHttpClient.layer));

/** Tells the server what time it is here, for whoever has not chosen a time zone. */
export const tellTimeZone = Effect.sync(() => {
  const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
  document.cookie = `whm_time_zone=${timeZone}; Path=/; SameSite=Lax; Max-Age=31536000`;
});
