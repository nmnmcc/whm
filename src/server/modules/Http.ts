/**
 * How drivers speak HTTP. Every request goes through `exchange`, so that all
 * of them end in time, no answer fills the memory, and no failure repeats an
 * address or a header, which may hold a secret.
 */
import { Context, Effect, Exit, Function, Option, Result, Schema, type Scope, Stream } from "effect";
import {
  type Headers,
  HttpClient,
  type HttpClientError,
  type HttpClientRequest,
  type HttpClientResponse,
} from "effect/http";

import { Fingerprint } from "#domain/Servers";
import type { HostName } from "#domain/Text";

import { calls, measured } from "../Measures.ts";
import { ModuleError, unreachable } from "./ModuleError.ts";

/**
 * Clients that know whom they speak to. One demands a valid certificate. The
 * others are for panels whose certificate is not valid, such as one that they
 * signed themselves: each takes only the certificate that staff trust, and
 * none while there is none. `outward` is for addresses that someone typed in,
 * and never goes to a server that is visited. They share no connection.
 */
export class Http extends Context.Service<
  Http,
  {
    readonly verifying: HttpClient.HttpClient;
    readonly pinned: (certificate: Fingerprint | null) => HttpClient.HttpClient;
    readonly outward: HttpClient.HttpClient;
  }
>()("wsctl/server/modules/Http") {}

/**
 * The host of a server that staff have set up, while a panel is asked about
 * it. Such a server is reached wherever it is, also in the network of the
 * operator, and every other address only where `Reach` admits.
 */
export const Visited = Context.Reference<HostName | null>("wsctl/server/modules/Visited", { defaultValue: () => null });

/** The client for a server, by whether its certificate has to be valid and else which one is trusted. */
export const clientFor = (
  { pinned, verifying }: Http["Service"],
  { fingerprint, verified }: { readonly verified: boolean; readonly fingerprint: Fingerprint | null },
): HttpClient.HttpClient => (verified ? verifying : pinned(fingerprint));

/** What a connection that met another certificate than the one that is trusted fails with, by its `code`. */
export const untrusted = "ERR_UNTRUSTED_CERTIFICATE";

/** That failure, with the certificate that the server showed, if it showed one. */
const Untrusted = Schema.Struct({ code: Schema.Literal(untrusted), certificate: Fingerprint });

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
const observed = <A extends Pick<Answer, "status">, R>(
  call: Effect.Effect<A, ModuleError, R>,
  _: unknown,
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

/** Waits a minute at most, and says why there was no answer. */
const timely = <A, R>(
  effect: Effect.Effect<A, HttpClientError.HttpClientError | ModuleError, R>,
): Effect.Effect<A, ModuleError, R> =>
  effect.pipe(
    Effect.timeout("60 seconds"),
    Effect.catchTags({
      TimeoutError: () => unreachable("There was no answer within a minute."),
      HttpClientError: ({ reason }) =>
        Option.match(Schema.decodeUnknownOption(Untrusted)(reason.cause), {
          onNone: () => unreachable(`The connection failed${codeOf(reason.cause)}.`),
          onSome: ({ certificate }) =>
            Effect.fail(
              new ModuleError({
                reason: "Unreachable",
                detail: `The server shows a certificate that is not trusted, with the SHA-256 fingerprint ${certificate}.`,
                certificate,
              }),
            ),
        }),
    }),
  );

/** Reads an answer as a whole. One without a body, such as `204 No Content`, says nothing. */
const textOf = (response: HttpClientResponse.HttpClientResponse) =>
  Effect.map(
    response.stream.pipe(
      Stream.catchReason("HttpClientError", "EmptyBodyError", () => Stream.empty),
      Stream.decodeText,
      Stream.runFoldEffect(
        () => "",
        (read, piece) =>
          read.length + piece.length > largest ? unreachable("The answer is too long.") : Effect.succeed(read + piece),
      ),
    ),
    (text): Answer => ({ status: response.status, headers: response.headers, text }),
  );

/** Sends a request and reads the whole answer, whatever its status: many systems explain errors in the body. */
export const exchange = Effect.fn("Http.exchange", { kind: "client" })(
  function* (client: HttpClient.HttpClient, request: HttpClientRequest.HttpClientRequest) {
    return yield* textOf(yield* client.execute(request));
  },
  timely,
  observed,
);

/** Sends a request and reads nothing but the status of the answer. The client lets go of the rest, however long that is. */
export const glance = Effect.fn("Http.glance", { kind: "client" })(
  function* (
    client: HttpClient.HttpClient.With<HttpClientError.HttpClientError, Scope.Scope>,
    request: HttpClientRequest.HttpClientRequest,
  ) {
    const { status } = yield* client.execute(request);
    return { status };
  },
  Effect.scoped,
  timely,
  observed,
);

/**
 * Sends a request for something that is too large to be read at once, such as
 * a file. A successful answer comes as a stream of what it brings, and any
 * other is read like those of `exchange`.
 */
export const opened = Effect.fn("Http.opened", { kind: "client" })(function* (
  client: HttpClient.HttpClient,
  request: HttpClientRequest.HttpClientRequest,
) {
  const response = yield* timely(client.execute(request));
  return isSuccess(response)
    ? Result.succeed(
        Stream.mapError(
          response.stream,
          () => new ModuleError({ reason: "Unreachable", detail: "The answer broke off." }),
        ),
      )
    : Result.fail(yield* timely(textOf(response)));
});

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
