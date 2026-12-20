/**
 * How drivers speak HTTP. Every request goes through `exchange`, so that all
 * of them end in time, no answer fills the memory, and no failure repeats an
 * address or a header, which may hold a secret.
 */
import { NodeHttpClient } from "@effect/platform-node";
import { Context, Effect, Exit, Function, Layer, Option, Schema, Stream } from "effect";
import { type Headers, HttpClient, type HttpClientRequest } from "effect/http";

import { beyond } from "../database/Changes.ts";
import { calls, measured } from "../Measures.ts";
import { ModuleError, unreachable } from "./ModuleError.ts";

const clientOf = (rejectUnauthorized: boolean) =>
  Effect.map(Layer.build(NodeHttpClient.layerUndiciOptions({ connect: { rejectUnauthorized } })), (services) =>
    HttpClient.mapRequestEffect(Context.get(services, HttpClient.HttpClient), (request) => Effect.as(beyond, request)),
  );

/**
 * Two clients, of which only one demands a valid certificate. The other is
 * for panels that the operator has marked so: whoever sits between whm and
 * such a panel can read what it is told. They share no connection.
 */
export class Http extends Context.Service<
  Http,
  { readonly verifying: HttpClient.HttpClient; readonly trusting: HttpClient.HttpClient }
>()("whm/server/modules/Http") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      return Http.of({ verifying: yield* clientOf(true), trusting: yield* clientOf(false) });
    }),
  );
}

export interface Answer {
  readonly status: number;
  readonly headers: Headers.Headers;
  readonly text: string;
}

/** In characters. No answer that is understood here comes near it. */
const largest = 8 * 1024 * 1024;

/** What Node.js calls a failure, such as `ECONNREFUSED` or `DEPTH_ZERO_SELF_SIGNED_CERT`. Its message may hold more. */
const codeOf = (cause: unknown): string =>
  Option.match(Schema.decodeUnknownOption(Schema.Struct({ code: Schema.String }))(cause), {
    onNone: () => "",
    onSome: ({ code }) => ` (${code})`,
  });

/** Measures a call. Of its address only the host is told, as the rest may hold a secret. */
const observed = <R>(
  call: Effect.Effect<Answer, ModuleError, R>,
  _: HttpClient.HttpClient,
  { method, url }: HttpClientRequest.HttpClientRequest,
) => {
  const host = URL.parse(url)?.host ?? "";
  return call.pipe(
    Effect.tap(({ status }) => Effect.annotateCurrentSpan("http.response.status_code", status)),
    Effect.provideService(HttpClient.TracerDisabledWhen, Function.constTrue),
    measured(calls, (exit) => ({ host, answered: Exit.isSuccess(exit) ? "yes" : "no" })),
    (observing) =>
      Effect.andThen(Effect.annotateCurrentSpan({ "http.request.method": method, "server.address": host }), observing),
  );
};

/** Sends a request and reads the whole answer, whatever its status: many systems explain errors in the body. */
export const exchange = Effect.fn("Http.exchange", { kind: "client" })(
  function* (client: HttpClient.HttpClient, request: HttpClientRequest.HttpClientRequest) {
    const response = yield* client.execute(request);
    const text = yield* response.stream.pipe(
      Stream.decodeText,
      Stream.runFoldEffect(
        () => "",
        (read, piece) =>
          read.length + piece.length > largest ? unreachable("The answer is too long.") : Effect.succeed(read + piece),
      ),
    );
    return { status: response.status, headers: response.headers, text } satisfies Answer;
  },
  Effect.timeout("60 seconds"),
  Effect.catchTags({
    TimeoutError: () => unreachable("There was no answer within a minute."),
    HttpClientError: ({ reason }) => unreachable(`The connection failed${codeOf(reason.cause)}.`),
  }),
  observed,
);

export const isSuccess = ({ status }: Pick<Answer, "status">): boolean => status >= 200 && status < 300;

/** Reads an answer in JSON. */
export const json =
  <S extends Schema.Constraint>(schema: S) =>
  ({ status, text }: Answer): Effect.Effect<S["Type"], ModuleError, S["DecodingServices"]> =>
    Schema.decodeEffect(Schema.fromJsonString(schema))(text).pipe(
      Effect.mapError(
        () => new ModuleError({ reason: "Unreachable", detail: `The answer makes no sense (status ${status}).` }),
      ),
    );
