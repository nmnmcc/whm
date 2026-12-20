/** What a browser does when wsctl wants to know that a person is there. */
import { Effect, Schema } from "effect";
import { Digest } from "effect/crypto";

import { work } from "#components/Proving";
import { proofHeader } from "#domain/Captcha";
import { Unproven } from "#domain/Errors";

/** The header with the solution of the puzzle that wsctl answered with. */
export const proofFor = Effect.fnUntraced(function* (response: Response) {
  const { puzzle } = yield* Effect.flatMap(
    Effect.promise(() => response.json()),
    Schema.decodeUnknownEffect(Schema.toCodecJson(Unproven)),
  );
  if (puzzle._tag !== "Work") return yield* Effect.die("Only the puzzle of wsctl is solved here");
  return { [proofHeader]: yield* work(yield* Digest.Digest)(puzzle) };
});

/** Sends a request, and again with the solution if wsctl answers with a puzzle. */
export const proven = Effect.fnUntraced(function* <E, R>(
  send: (headers: Readonly<Record<string, string>>) => Effect.Effect<Response, E, R>,
) {
  const first = yield* send({});
  return first.status === 428 ? yield* send(yield* proofFor(first)) : first;
});
