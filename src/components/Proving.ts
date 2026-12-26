/**
 * Shows wsctl that a person is there, where it asks for that: it answers with
 * status 428 and a puzzle, which the browser solves before it sends the
 * request again with the solution.
 */
import { Array, Effect, flow, Option } from "effect";
import { Digest } from "effect/crypto";
import { HttpClientRequest } from "effect/http";

import { isSolved, proofHeader, type Puzzle, workOf } from "#domain/Captcha";
import { Unproven } from "#domain/Errors";

import { retrying } from "./Retrying.ts";

/** How many digests are made at once. */
const batch = 256;

type Work = Extract<Puzzle, { readonly _tag: "Work" }>;

/** Finds the number that solves the puzzle of wsctl, by trying one after the other. */
export const work =
  (digest: Digest.Digest["Service"]) =>
  ({ bits, challenge }: Work): Effect.Effect<string> => {
    const encoder = new TextEncoder();
    const tried = (number: number) =>
      Effect.map(Effect.orDie(digest.digest(Digest.sha256, encoder.encode(workOf(challenge, number)))), (hashed) =>
        isSolved(hashed, bits) ? Option.some(number) : Option.none(),
      );
    const search = (from: number): Effect.Effect<string> =>
      Effect.flatMap(
        Effect.forEach(Array.range(from, from + batch - 1), tried, { concurrency: "unbounded" }),
        (found) =>
          Option.match(Array.head(Array.getSomes(found)), {
            onNone: () => search(from + batch),
            onSome: (number) => Effect.succeed(workOf(challenge, number)),
          }),
      );
    return search(0);
  };

/** What the browser shows instead of a solution, if it has none. */
export type Solver = (puzzle: Puzzle) => Effect.Effect<Option.Option<string>>;

/** Has a client solve the puzzles of one kind that it is answered with, and send the request again. */
const solving = (kind: Puzzle["_tag"], solve: Solver) =>
  retrying(428, Unproven, ({ puzzle }, request) =>
    puzzle._tag === kind
      ? Effect.map(
          solve(puzzle),
          Option.map((proof) => HttpClientRequest.setHeader(request, proofHeader, proof)),
        )
      : Effect.succeedNone,
  );

/** Has a client solve the puzzles that it is answered with. That of wsctl may come after that of a service that is down. */
export const proving = (solve: Solver) => flow(solving("Widget", solve), solving("Work", solve));
