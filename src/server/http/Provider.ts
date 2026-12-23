/**
 * Where other programs of the operator speak OpenID Connect with wsctl: what they
 * learn of it from its address, where they send people, and where they change
 * codes for tokens and ask who someone is.
 */
import { Effect, Layer, Option, Predicate, Record, Redacted, Result, String } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse, UrlParams } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { customerCookie } from "#domain/api/Access";

import * as Applications from "../Applications.ts";
import { office } from "../Operation.ts";
import * as Sessions from "../Sessions.ts";
import * as SigningKeys from "../SigningKeys.ts";
import { wordingFor } from "../Wording.ts";
import { readingOf } from "./Reader.ts";

/** Nobody keeps what is told here, neither the program nor anyone in between. */
const unkept = { "cache-control": "no-store", pragma: "no-cache" };

const answer = (body: unknown, status = 200, headers: Readonly<Record<string, string>> = {}) =>
  HttpServerResponse.jsonUnsafe(body, { status, headers: { ...unkept, ...headers } });

/** What anyone may read, also a script on the page of a program. */
const open = (body: unknown) =>
  HttpServerResponse.jsonUnsafe(body, { headers: { "access-control-allow-origin": "*" } });

/** The fields of a form. One that is sent twice counts as not sent. */
const formOf = (request: HttpServerRequest.HttpServerRequest) =>
  Effect.map(
    Effect.orElseSucceed(request.urlParamsBody, () => UrlParams.empty),
    (params) => Record.filter(UrlParams.toRecord(params), Predicate.isString),
  );

const authorize = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const parameters =
    request.method === "POST"
      ? yield* formOf(request)
      : Record.filter(yield* HttpServerRequest.ParsedSearchParams, Predicate.isString);
  const person = Option.getOrNull(yield* Sessions.userOf(yield* HttpApiBuilder.securityDecode(customerCookie)));
  return yield* Applications.authorize(parameters, person).pipe(
    Effect.map(({ url }) => HttpServerResponse.redirect(url, { status: 303, headers: unkept })),
    // A page in plain text, as there is nowhere to send them.
    Effect.catchTag("Refused", ({ rule }) =>
      Effect.map(office, ({ settings }) => {
        const reading = readingOf(request, settings, null);
        return HttpServerResponse.text(wordingFor(reading, settings).messages.rule[rule], {
          status: 400,
          headers: { ...unkept, "content-language": reading.language },
        });
      }),
    ),
  );
});

const token = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const { authorization } = request.headers;
  const outcome = yield* Applications.exchange(yield* formOf(request), authorization);
  return Result.match(outcome, {
    onSuccess: (body) => answer(body),
    onFailure: (error) =>
      error === "invalid_client"
        ? answer({ error }, 401, authorization === undefined ? {} : { "www-authenticate": 'Basic realm="wsctl"' })
        : answer({ error }, 400),
  });
});

const userinfo = Effect.gen(function* () {
  const { headers } = yield* HttpServerRequest.HttpServerRequest;
  const [scheme, shown = ""] = String.split(" ")(headers["authorization"] ?? "");
  const claims =
    String.toLowerCase(scheme) === "bearer" && shown !== ""
      ? yield* Applications.userinfo(Redacted.make(shown))
      : Option.none();
  return Option.match(claims, {
    onNone: () => answer({ error: "invalid_token" }, 401, { "www-authenticate": 'Bearer error="invalid_token"' }),
    onSome: (told) => answer(told),
  });
});

const { paths } = Applications;

export const layer = Layer.mergeAll(
  HttpRouter.add("GET", `/${paths.discovery}`, Effect.map(Applications.discovery, open)),
  HttpRouter.add("GET", `/${paths.keys}`, Effect.map(SigningKeys.published, open)),
  HttpRouter.add("GET", `/${paths.authorize}`, authorize),
  HttpRouter.add("POST", `/${paths.authorize}`, authorize),
  HttpRouter.add("POST", `/${paths.token}`, token),
  HttpRouter.add("GET", `/${paths.userinfo}`, userinfo),
  HttpRouter.add("POST", `/${paths.userinfo}`, userinfo),
);
