/**
 * Passes requests on to the demo. The pages of wsctl are below `at/<tab>/`, and
 * the tab that is named there has the world that answers. Nothing is kept
 * here, as browsers end a service worker whenever they like.
 */
/// <reference lib="webworker" />
import { Array, Effect, Predicate, Record, Schema, String } from "effect";

import { Answer, type Request as Asked } from "./Exchange.ts";

declare const self: ServiceWorkerGlobalScope;

const home = new URL(self.registration.scope);
const pages = `${home.pathname}at/`;

/** The tab whose world a request is for. */
const tabOf = (address: string): string | undefined => {
  const { origin, pathname } = new URL(address);
  return origin === home.origin && String.startsWith(pages)(pathname)
    ? String.split("/")(String.slice(pages.length)(pathname))[0]
    : undefined;
};

/** Answers that have no body must not get an empty one either. */
const bodiless = [204, 205, 304];

const relayed = Effect.fnUntraced(function* (request: Request, tab: string) {
  const client = yield* Effect.promise(() => self.clients.get(tab));
  // The tab was closed or began anew.
  if (Predicate.isUndefined(client)) return Response.redirect(home);
  const body = new Uint8Array(yield* Effect.promise(() => request.arrayBuffer()));
  const answer = yield* Effect.callback<unknown>((resume) => {
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener("message", ({ data }) => resume(Effect.succeed(data)), { once: true });
    port1.start();
    const asked = {
      method: request.method,
      url: request.url,
      headers: Record.fromEntries(request.headers),
      body,
    } satisfies Record<keyof Asked, unknown>;
    client.postMessage(asked, [port2, body.buffer]);
  });
  const { body: content, headers, status } = yield* Schema.decodeUnknownEffect(Answer)(answer);
  const { location } = headers;
  return new Response(Array.contains(bodiless, status) ? null : content, {
    status,
    // What a service worker makes has no address from which a path could go on.
    headers: Predicate.isUndefined(location) ? headers : { ...headers, location: new URL(location, request.url).href },
  });
});

self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const tab = tabOf(event.request.url);
  if (Predicate.isNotUndefined(tab)) event.respondWith(Effect.runPromise(relayed(event.request, tab)));
});
/** Tells a tab by which name it is known here. */
self.addEventListener("message", ({ ports, source }) => {
  if (source instanceof Client) ports[0]?.postMessage(source.id);
});
