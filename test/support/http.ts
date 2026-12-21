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
  /** Where it need not be, the certificate that was trusted. */
  readonly pinned: string | null;
}

export interface Reply {
  readonly status?: number;
  readonly headers?: Readonly<Record<string, string>>;
  /** Nothing, for a status that has no content. */
  readonly body: string | null;
}

const bodyOf = ({ body }: HttpClientRequest.HttpClientRequest): string =>
  body._tag === "Uint8Array" ? new TextDecoder().decode(body.body) : "";

/** The clients that modules speak through, led to `answer`, and what they have sent so far. */
export const simulate = (answer: (received: Received) => Reply) =>
  Effect.map(Ref.make<ReadonlyArray<Received>>([]), (log) => {
    const clientOf = (isVerified: boolean, pinned: string | null) =>
      HttpClient.make((request, url) =>
        Effect.gen(function* () {
          const received = {
            method: request.method,
            url,
            headers: request.headers,
            body: bodyOf(request),
            isVerified,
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
        Http.of({ verifying: clientOf(true, null), pinned: (certificate) => clientOf(false, certificate) }),
      ),
      received: Ref.get(log),
    };
  });
