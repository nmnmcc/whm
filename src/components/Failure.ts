/** Why the server did not do or show something, in words. */
import { Match, Schema } from "effect";
import { HttpApiClientError, HttpApiError } from "effect/http-api";

import { Forbidden, NotFound, Refused, Unauthorized, Unconfirmed, Unproven } from "#domain/Errors";
import { refusalText } from "#localization/Refusals";

import type { Wording } from "./Words.ts";

export const Failure = Schema.Union([
  Refused,
  NotFound,
  Forbidden,
  Unauthorized,
  Unconfirmed,
  Unproven,
  HttpApiError.BadRequestProblem,
  HttpApiError.InternalServerErrorProblem,
  HttpApiClientError.HttpApiClientError,
]);
export type Failure = typeof Failure.Type;

export const explain = (failure: Failure, { messages }: Wording): string => {
  const { common } = messages;
  return Match.valueTags(failure, {
    Refused: (refused) => refusalText(refused, messages),
    NotFound: () => common.failure.missing,
    Forbidden: () => common.failure.forbidden,
    // The client leaves the page as soon as a session has ended.
    Unauthorized: () => common.failure.forbidden,
    // Somebody closed the dialog that asked for it.
    Unconfirmed: () => common.failure.unconfirmed,
    // The browser has solved the puzzle by itself, unless that failed or somebody closed the one of a service.
    Unproven: () => common.failure.unproven,
    BadRequestProblem: () => common.failure.invalid,
    InternalServerErrorProblem: () => common.failure.broken,
    HttpApiClientError: ({ kind, status }) =>
      kind === "TransportError"
        ? common.failure.unreachable
        : status === 429
          ? common.failure.tooMany
          : common.failure.broken,
  });
};
