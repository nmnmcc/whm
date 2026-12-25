/** Takes over a page that the server has made, in the browser. */
import { Effect, Layer, Logger, Option, Record, Schema } from "effect";
import { Digest } from "effect/crypto";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { KeyValueStore } from "effect/persistence";

import type { SiteView } from "#domain/Site";

import { Confirmer, confirming } from "./Confirming.ts";
import type { Signal } from "./Early.ts";
import { telling } from "./Idle.ts";
import { noticing, renewing } from "./Outdated.ts";
import { proving } from "./Proving.ts";
import { heeding, SessionStanding } from "./SessionOver.ts";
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
 * Calls the API of the installation, which is below `base`. Where wsctl wants
 * to know that a person is there, the puzzle is solved and the request sent
 * again, and so it is where whoever is signed in has to show first that it is
 * them. The page is told when the session is over, and tells how long ago
 * somebody was there.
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
        heeding(yield* SessionStanding),
        yield* telling,
      );
    }),
  ).pipe(Layer.provide([FetchHttpClient.layer, Digest.layerWebCrypto]));

/** What goes wrong stands in the console as what it is, where browsers and tests look for it. */
export const logging = Logger.layer([Logger.withLeveledConsole(Logger.formatSimple)]);

/** What the browser keeps for this site. If it must not keep anything, that lasts as long as the page is open. */
export const storage = KeyValueStore.layerStorage(() => window.localStorage).pipe(
  Layer.catchCause(() => KeyValueStore.layerMemory),
);

const announce = (told: Signal) => Effect.sync(() => document.dispatchEvent(new Event(told)));

/** Whoever has pressed something in a page that cannot be taken over learns that it will not be done. */
export const orStuck = Effect.tapCause(() => announce("wsctl:stuck"));

/**
 * After an update, the next page is asked for as a whole. The server keeps the
 * scripts of the version that is open here for a while. Once it does not have
 * them any more, the page is asked for again. One that does not get its scripts
 * from the beginning says so, and is not asked for again.
 */
const replaceWhenOutdated = Effect.gen(function* () {
  yield* Effect.sync(() => window.addEventListener("vite:preloadError", () => window.location.reload()));
  yield* Effect.forkScoped(renewing);
});

type Pages = Readonly<Record<string, { readonly preload: () => Promise<unknown> }>>;

/** Whether the script of a page has come. An address that leads to no page has none. */
const isLoaded = (pages: Pages, tag: string) =>
  Option.match(Record.get(pages, tag), {
    onNone: () => Effect.succeed(true),
    onSome: (page) =>
      Effect.callback<boolean>((resume, signal) => {
        // `preload` ends in the same way if it has not come, and only Vite tells of it.
        window.addEventListener("vite:preloadError", () => resume(Effect.succeed(false)), { once: true, signal });
        void page.preload().then(() => resume(Effect.succeed(true)));
      }),
  });

/**
 * Takes a page over as a whole: the script of the page itself is there before the frame around it begins, so that no part
 * of it can be pressed while another cannot. `Early.ts` hears when, and does then what somebody has done before. Without
 * that script the page stays as it came, and says so.
 */
export const takeOver = <E, R>(
  pages: Pages,
  { _tag }: { readonly _tag: string },
  hydrate: Effect.Effect<{ readonly adopted: Effect.Effect<void> }, E, R>,
) =>
  Effect.gen(function* () {
    if (yield* isLoaded(pages, _tag)) {
      yield* announce("wsctl:taking");
      const { adopted } = yield* hydrate;
      yield* adopted;
      yield* announce("wsctl:ready");
      yield* replaceWhenOutdated;
    } else {
      yield* announce("wsctl:stuck");
    }
  });
