/** Sends a request once more where the server wants something first, and says so in its answer. */
import { Effect, Option, Schema } from "effect";
import { HttpClient, type HttpClientRequest } from "effect/http";

/**
 * Has a client answer what the server asks with a status. Without anything to
 * send, whoever made the request learns what the server has said.
 */
export const retrying =
  <Question, Code>(
    status: number,
    question: Schema.Codec<Question, Code>,
    answer: (
      question: Question,
      request: HttpClientRequest.HttpClientRequest,
    ) => Effect.Effect<Option.Option<HttpClientRequest.HttpClientRequest>>,
  ) =>
  (client: HttpClient.HttpClient): HttpClient.HttpClient =>
    HttpClient.transform(client, (effect, request) =>
      Effect.filterOrElse(
        effect,
        (response) => response.status !== status,
        (response) =>
          Effect.gen(function* () {
            const asked = Option.flatMap(yield* Effect.option(response.json), Schema.decodeUnknownOption(question));
            const next = Option.isNone(asked) ? Option.none() : yield* answer(asked.value, request);
            return Option.isNone(next) ? response : yield* client.execute(next.value);
          }),
      ),
    );
