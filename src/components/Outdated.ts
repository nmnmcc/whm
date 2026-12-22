/**
 * Whether another version of wsctl has taken over since this page was opened. The page goes on as well as it can, as
 * whoever looks at it may be in the middle of something, and the next one is asked for as a whole.
 */
import { Effect, MutableRef, Stream } from "effect";
import { HttpClient } from "effect/http";
import { Router } from "effect/ui";

import { buildHeader } from "#domain/Build";

const hasChanged = MutableRef.make(false);

export const isOutdated = (): boolean => MutableRef.get(hasChanged);

/** Has a client look at which build the server has. */
export const noticing = (client: HttpClient.HttpClient): HttpClient.HttpClient =>
  HttpClient.tap(client, ({ headers }) =>
    Effect.sync(() => {
      const own = document.querySelector(`meta[name="${buildHeader}"]`)?.getAttribute("content");
      const theirs = headers[buildHeader];
      if (own !== undefined && theirs !== undefined && theirs !== own) MutableRef.set(hasChanged, true);
    }),
  );

const pathOf = ({ url }: Router.Location) => new URL(url, window.location.origin).pathname;

/** Has the server make the page that somebody goes to, once this version is not the one of the server any more. */
export const renewing = Router.Router.use(({ changes }) =>
  changes.pipe(
    Stream.map(pathOf),
    Stream.changes,
    Stream.drop(1),
    Stream.runForEach(() => Effect.sync(() => isOutdated() && window.location.reload())),
  ),
);
