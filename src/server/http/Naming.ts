/** Finds out which account a request is about, for those who get into several: every page says which one it shows. */
import { Array, Effect, Option, pipe, Schema } from "effect";
import { HttpRouter, HttpServerRequest } from "effect/http";

import { accountHeader, accountInAddress } from "#domain/api/Access";
import { CustomerId } from "#domain/Ids";

import { Chosen, Named } from "../Sessions.ts";
import { Site } from "../Site.ts";

const account = Schema.decodeUnknownOption(CustomerId);

/** What does not name an account that there may be is still not about any other. */
const read = (said: string | null | undefined) =>
  Option.map(Option.fromNullishOr(said), (name) => Option.getOrElse(account(name), () => "none" as const));

const named = Effect.gen(function* () {
  const { url: site } = yield* Site;
  const { headers, url } = yield* HttpServerRequest.HttpServerRequest;
  const inAddress = (address: string | undefined) =>
    pipe(
      Option.fromNullishOr(URL.parse(address ?? "", site)),
      Option.filter(({ origin }) => origin === site.origin),
      Option.flatMap(({ searchParams }) => read(searchParams.get(accountInAddress))),
    );
  return pipe(
    read(headers[accountHeader]),
    Option.orElse(() => inAddress(url)),
    // A link, a picture and a file have an address of their own, and are of the account of the page that they stand on.
    Option.orElse(() => inAddress(headers["referer"])),
    Option.getOrNull,
  );
});

/** Whether whoever sits there has asked themselves: from this site, or from none, as from a bookmark. */
const isChosen = Effect.map(HttpServerRequest.HttpServerRequest, ({ headers }) =>
  Array.contains(["same-origin", "none"], headers["sec-fetch-site"]),
);

export const layer = HttpRouter.middleware(
  Effect.map(
    Site,
    (site) => (httpEffect) =>
      httpEffect.pipe(
        Effect.provideServiceEffect(Named, Effect.provideService(named, Site, site)),
        Effect.provideServiceEffect(Chosen, isChosen),
      ),
  ),
).layer;
