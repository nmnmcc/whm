/** Another system, played by a function. */
import { Effect, Layer, Ref } from "effect";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "effect/http";

import { Http } from "#server/modules/Http";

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

/** The clients that modules speak through, led to `answer`, and what they have sent so far. */
export const simulate = (answer: (received: Received) => Reply) =>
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
          const { status = 200, headers = {}, body } = answer(received);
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
