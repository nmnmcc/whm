/** Why the server did not do or show something, in words. */
import { Match, Schema } from "effect";
import { HttpApiClientError, HttpApiError } from "effect/http-api";

import { TooLarge, WrongMediaType } from "#domain/api/Protocol";
import { Denial } from "#domain/Errors";
import { denialText } from "#localization/Refusals";

import type { Wording } from "./Words.ts";

export const Failure = Schema.Union([
  ...Denial.members,
  HttpApiError.BadRequestProblem,
  TooLarge,
  WrongMediaType,
  HttpApiError.InternalServerErrorProblem,
  HttpApiClientError.HttpApiClientError,
]);
export type Failure = typeof Failure.Type;

const isDenial = Schema.is(Denial);

export const explain = (failure: Failure, words: Wording): string => {
  if (isDenial(failure)) return denialText(failure, words);
  const { common, denial } = words.messages;
  const { failure: texts } = common;
  return Match.valueTags(failure, {
    BadRequestProblem: () => texts.invalid,
    TooLarge: () => texts.tooLarge,
    WrongMediaType: () => texts.broken,
    InternalServerErrorProblem: ({ instance }) => (instance === undefined ? texts.broken : denial.broken(instance)),
    HttpApiClientError: ({ kind }) => (kind === "TransportError" ? texts.unreachable : texts.broken),
  });
};
