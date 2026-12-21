/** Where panels ask where someone goes who follows one of the links to pages here that they show. */
import { Effect, Option, Predicate, Record, Schema, String } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse, UrlParams } from "effect/http";

import { Actor } from "#domain/Actor";

import * as PanelLinks from "../PanelLinks.ts";

const fieldsOf = (request: HttpServerRequest.HttpServerRequest) =>
  String.includes("json")(request.headers["content-type"] ?? "")
    ? Effect.orElseSucceed(request.json, () => null)
    : Effect.map(
        Effect.orElseSucceed(request.urlParamsBody, () => UrlParams.empty),
        (params) => Record.filter(UrlParams.toRecord(params), Predicate.isString),
      );

const enter = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const followed = Schema.decodeUnknownOption(PanelLinks.Followed)(yield* fieldsOf(request));
  const ip = Option.getOrElse(request.remoteAddress, () => "");
  const address = Option.isNone(followed)
    ? Option.none()
    : yield* PanelLinks.enter(followed.value).pipe(Effect.provideService(Actor, { _tag: "Guest", ip }));
  const headers = { "cache-control": "no-store" };
  return Option.match(address, {
    // The panel then sends them to the page itself.
    onNone: () => HttpServerResponse.jsonUnsafe({ error: "unknown_link" }, { status: 404, headers }),
    onSome: ({ href }) => HttpServerResponse.jsonUnsafe({ redirect_url: href }, { headers }),
  });
});

export const layer = HttpRouter.add("POST", "/panel/entrance", enter);
