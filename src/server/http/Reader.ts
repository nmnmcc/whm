/** How someone who asks for a page reads: in which language, by the conventions of which place, and in what time. */
import { Array, DateTime, Duration, Effect, Option, pipe, Predicate, Schema } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import { Language } from "#domain/Language";
import type { Settings } from "#domain/Settings";
import type { Reading } from "#domain/Site";
import type { CountryCode } from "#domain/Text";
import { accepted, languageFor, regionFor } from "#localization/Negotiation";

/** The browser keeps what a visitor has chosen, and says what time it is there. */
const languageCookie = "whm_language";
const timeZoneCookie = "whm_time_zone";

/** What someone has in their account. */
export interface Preferences {
  readonly language: Language;
  readonly region?: CountryCode | null;
  readonly timeZone: string | null;
}

const isLanguage = Schema.is(Language);

/** The language that a link asks for, as those do with which search engines find each translation. */
const asked = (request: HttpServerRequest.HttpServerRequest): Option.Option<Language> =>
  HttpServerRequest.toURL(request).pipe(
    Option.map((url) => url.searchParams.get("language")),
    Option.filter(isLanguage),
  );

const chosen = ({ cookies }: HttpServerRequest.HttpServerRequest): Option.Option<Language> =>
  Option.liftPredicate(cookies[languageCookie], isLanguage);

const isZone = (name: string): boolean => Option.isSome(DateTime.zoneFromString(name));

export const readingOf = (
  request: HttpServerRequest.HttpServerRequest,
  settings: Settings,
  account: Preferences | null,
): Reading => {
  const tags = accepted(request.headers["accept-language"]);
  const language =
    account?.language ??
    pipe(
      asked(request),
      Option.orElse(() => chosen(request)),
      Option.getOrElse(() => languageFor(tags, settings.language)),
    );
  return {
    language,
    region: account?.region ?? regionFor(tags, language),
    timeZone: pipe(
      Array.make(account?.timeZone, request.cookies[timeZoneCookie]),
      Array.filter(Predicate.isNotNullish),
      Array.findFirst(isZone),
      Option.getOrElse(() => DateTime.zoneToString(settings.timeZone)),
    ),
  };
};

/** Keeps the language that a link asked for. */
export const remembering = (
  request: HttpServerRequest.HttpServerRequest,
  response: HttpServerResponse.HttpServerResponse,
) =>
  Option.match(asked(request), {
    onNone: () => Effect.succeed(response),
    onSome: (language) =>
      Effect.orDie(
        HttpServerResponse.setCookie(response, languageCookie, language, {
          path: "/",
          sameSite: "lax",
          maxAge: Duration.days(365),
        }),
      ),
  });
