/** The API as one effect, which the server calls for requests from outside, and for the pages it renders. */
import { Context, Effect, Layer, Number, Ref, Scope } from "effect";
import { Headers, HttpClient, HttpClientRequest, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { Site } from "../Site.ts";
import * as Api from "./Api.ts";
import * as Gateways from "./Gateways.ts";

/** What comes with each request. */
type Requested = HttpServerRequest.HttpServerRequest | Scope.Scope;

const api = HttpRouter.toHttpEffect(Layer.merge(Api.layer, Gateways.layer));
type Answer = Effect.Success<typeof api>;

export class Backend extends Context.Service<
  Backend,
  { readonly answer: Effect.Effect<Effect.Success<Answer>, Effect.Error<Answer>, Requested> }
>()("whm/server/http/Backend") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const services = yield* Effect.context<Exclude<Effect.Services<Answer>, Requested>>();
      const answer = yield* api;
      return Backend.of({
        answer: Effect.updateContext(answer, (request: Context.Context<Requested>) => Context.merge(services, request)),
      });
    }),
  );
}

/**
 * A client for the API that asks in the name of whoever made a request: with
 * their cookies, and from where they are. It only reads, so that what an
 * answer would change in the browser is not passed on. The status is the
 * highest of all answers, which is that of the page for which they were asked.
 */
export const clientFor = Effect.fnUntraced(function* ({ headers, remoteAddress }: HttpServerRequest.HttpServerRequest) {
  const { answer } = yield* Backend;
  const { url } = yield* Site;
  const scope = yield* Scope.Scope;
  const status = yield* Ref.make(200);
  const client = HttpClient.make((request) => {
    const asked = HttpServerRequest.fromClientRequest(request).modify({
      remoteAddress,
      headers: Headers.merge(request.headers, Headers.fromInput({ cookie: headers["cookie"] })),
    });
    return answer.pipe(
      Effect.provideService(HttpServerRequest.HttpServerRequest, asked),
      Effect.provideService(Scope.Scope, scope),
      Effect.tap((response) => Ref.update(status, Number.max(response.status))),
      Effect.map((response) => HttpServerResponse.toClientResponse(response, { request })),
      Effect.orDie,
    );
  });
  return {
    client: client.pipe(
      HttpClient.mapRequest(HttpClientRequest.prependUrl(url.origin)),
      HttpClient.tapError((error) => Effect.logError("A page could not ask the API", error)),
    ),
    status: Ref.get(status),
  };
});
