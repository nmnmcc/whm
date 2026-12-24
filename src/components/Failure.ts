/** Why the server did not do or show something, in words. */
import { Array, Match, Schema } from "effect";
import { HttpApiClientError, HttpApiError } from "effect/http-api";

import { TooLarge, WrongMediaType } from "#domain/api/Protocol";
import { Denial, type Rule } from "#domain/Errors";
import { denialText } from "#localization/Refusals";

import { isOutdated } from "./Outdated.ts";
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

/** Whether the server has understood it and does not want it. */
export const isDenial = Schema.is(Denial);

/** Whether it was one of these rules. */
export const isRefusal = (failure: Failure, ...rules: ReadonlyArray<Rule>): boolean =>
  failure._tag === "Refused" && Array.contains(rules, failure.rule);

export const explain = (failure: Failure, words: Wording): string => {
  if (isDenial(failure)) return denialText(failure, words);
  const { common, denial } = words.messages;
  const { failure: texts } = common;
  // Each version of wsctl understands its own pages. The next one may ask for more, and answer something else.
  const misunderstood = isOutdated() ? texts.outdated : null;
  return Match.valueTags(failure, {
    BadRequestProblem: () => misunderstood ?? texts.invalid,
    TooLarge: () => texts.tooLarge,
    WrongMediaType: () => texts.broken,
    InternalServerErrorProblem: ({ instance }) => (instance === undefined ? texts.broken : denial.broken(instance)),
    HttpApiClientError: ({ kind }) => (kind === "TransportError" ? texts.unreachable : (misunderstood ?? texts.broken)),
  });
};
