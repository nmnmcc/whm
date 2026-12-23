/**
 * Other systems, played by functions: what a module sends them, and what they
 * answer.
 *
 * @since 0.1.0
 */
import { NodeCrypto } from "@effect/platform-node";
import { Effect, Layer, Ref, Result, Schema, Struct } from "effect";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "effect/http";

import type { Database } from "#server/database/Database";
import { Http } from "#server/modules/Http";
import type { ModuleError } from "#server/modules/ModuleError";

import type { Services } from "./Kinds.ts";

/**
 * A request as the other system received it.
 *
 * @since 0.1.0
 */
export interface Received {
  readonly method: string;
  /** With the parameters of the request. */
  readonly url: URL;
  readonly headers: Readonly<Record<string, string | undefined>>;
  readonly body: string;
  /** Whether the certificate of the system had to be valid. */
  readonly isVerified: boolean;
  /** Whether it came by the way for addresses that someone typed in. */
  readonly isGuarded: boolean;
  /** Where it need not be, the certificate that was trusted. */
  readonly pinned: string | null;
}

/**
 * What the other system answers.
 *
 * @since 0.1.0
 */
export interface Reply {
  readonly status?: number;
  readonly headers?: Readonly<Record<string, string>>;
  /** Nothing, for a status that has no content. */
  readonly body: string | null;
}

/** A form is read as it goes over the wire, with the files in it. */
const bodyOf = ({ body }: HttpClientRequest.HttpClientRequest): Effect.Effect<string> => {
  if (body._tag === "Uint8Array") return Effect.succeed(new TextDecoder().decode(body.body));
  if (body._tag === "FormData") return Effect.promise(() => new Response(body.formData).text());
  return Effect.succeed("");
};

/**
 * The clients that modules speak through, led to `answer`, and what they have
 * sent so far. `answer` may be an effect, such as a fake of the provider that
 * keeps what it was told.
 *
 * @since 0.1.0
 */
export const simulate = (answer: (received: Received) => Reply | Effect.Effect<Reply>) =>
  Effect.map(Ref.make<ReadonlyArray<Received>>([]), (log) => {
    const clientOf = ({
      isVerified = true,
      isGuarded = false,
      pinned = null,
    }: {
      readonly isVerified?: boolean;
      readonly isGuarded?: boolean;
      readonly pinned?: string | null;
    }) =>
      HttpClient.make((request, url) =>
        Effect.gen(function* () {
          const received = {
            method: request.method,
            url,
            headers: request.headers,
            body: yield* bodyOf(request),
            isVerified,
            isGuarded,
            pinned,
          } satisfies Received;
          yield* Ref.update(log, (before) => [...before, received]);
          const given = answer(received);
          const { status = 200, headers = {}, body } = Effect.isEffect(given) ? yield* given : given;
          return HttpClientResponse.fromWeb(request, new Response(body, { status, headers }));
        }),
      );
    return {
      http: Layer.succeed(
        Http,
        Http.of({
          verifying: clientOf({}),
          pinned: (certificate) => clientOf({ isVerified: false, pinned: certificate }),
          outward: clientOf({ isGuarded: true }),
        }),
      ),
      received: Ref.get(log),
    };
  });

/**
 * The services that wsctl gives a module, but the database: the clients of
 * `simulate`, and the cryptography of Node.js.
 *
 * @since 0.1.0
 */
export const services = <E, R>(http: Layer.Layer<Http, E, R>): Layer.Layer<Exclude<Services, Database>, E, R> =>
  Layer.merge(http, NodeCrypto.layer);

/**
 * An answer of 200 with a body.
 *
 * @since 0.1.0
 */
export const ok = (body: string): Reply => ({ body });

const Body = Schema.fromJsonString(Schema.Json);

/**
 * An answer in JSON.
 *
 * @since 0.1.0
 */
export const json = (body: Schema.Json, status = 200): Reply => ({
  status,
  body: Result.getOrThrow(Schema.encodeResult(Body)(body)),
});

/**
 * What requests said in JSON.
 *
 * @since 0.1.0
 */
export const bodiesOf = (received: ReadonlyArray<Received>) =>
  Effect.orDie(Effect.forEach(received, ({ body }) => Schema.decodeEffect(Body)(body)));

/**
 * Why something was not done.
 *
 * @since 0.1.0
 */
export const failureOf = <A, R>(attempt: Effect.Effect<A, ModuleError, R>) =>
  Effect.map(Effect.flip(attempt), Struct.pick(["reason", "detail"]));
