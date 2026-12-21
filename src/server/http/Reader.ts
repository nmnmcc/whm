/**
 * How someone who asks for a page reads: in which language, by the conventions
 * of which place, in what time, and prices in which currency.
 */
import { Array, DateTime, Duration, Effect, Option, pipe, Predicate, Schema } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import { Language } from "#domain/Language";
import type { Settings } from "#domain/Settings";
import { Mode, type Reading } from "#domain/Site";
import { type CountryCode, CurrencyCode } from "#domain/Text";
import { accepted, languageFor, regionFor } from "#localization/Negotiation";

/** The browser keeps what a visitor has chosen, and says what time it is there. */
const languageCookie = "wsctl_language";
const currencyCookie = "wsctl_currency";
const timeZoneCookie = "wsctl_time_zone";
const modeCookie = "wsctl_mode";

/** What someone has in their account. */
export interface Preferences {
  readonly language: Language;
  readonly region?: CountryCode | null;
  readonly timeZone?: string | null;
}

/** What a link asks for, as those do with which search engines find each translation. */
const askedOf =
  <A>(name: string, isOne: (value: unknown) => value is A) =>
  (request: HttpServerRequest.HttpServerRequest): Option.Option<A> =>
    HttpServerRequest.toURL(request).pipe(
      Option.map((url): unknown => url.searchParams.get(name)),
      Option.filter(isOne),
    );

const isLanguage = Schema.is(Language);
const askedLanguage = askedOf("language", isLanguage);
const isCurrency = Schema.is(CurrencyCode);
const askedCurrency = askedOf("currency", isCurrency);

const isMode = Schema.is(Mode);

const isZone = (name: string): boolean => Option.isSome(DateTime.zoneFromString(name));

export const readingOf = (
  request: HttpServerRequest.HttpServerRequest,
  settings: Settings,
  account: Preferences | null,
): Reading => {
  const tags = accepted(request.headers["accept-language"]);
  const ownTime = pipe(
    Array.make(account?.timeZone, request.cookies[timeZoneCookie]),
    Array.filter(Predicate.isNotNullish),
    Array.findFirst(isZone),
  );
  const language =
    account?.language ??
    pipe(
      askedLanguage(request),
      Option.orElse(() => Option.liftPredicate(request.cookies[languageCookie], isLanguage)),
      Option.getOrElse(() => languageFor(tags, settings.language)),
    );
  return {
    language,
    region: account?.region ?? regionFor(tags, language),
    timeZone: Option.getOrElse(ownTime, () => DateTime.zoneToString(settings.timeZone)),
    isOwnTime: Option.isSome(ownTime),
    currency: pipe(
      askedCurrency(request),
      Option.orElse(() => Option.liftPredicate(request.cookies[currencyCookie], isCurrency)),
      Option.getOrNull,
    ),
    mode: Option.getOrElse(Option.liftPredicate(request.cookies[modeCookie], isMode), () => "system"),
  };
};

const kept = { path: "/", sameSite: "lax", secure: true, maxAge: Duration.days(365) } as const;

/** Keeps the language and the currency that a link asked for. */
export const remembering = (
  request: HttpServerRequest.HttpServerRequest,
  response: HttpServerResponse.HttpServerResponse,
) => {
  const choices: ReadonlyArray<readonly [cookie: string, asked: Option.Option<string>]> = [
    [languageCookie, askedLanguage(request)],
    [currencyCookie, askedCurrency(request)],
  ];
  const remembered = Effect.reduce(
    choices,
    () => response,
    (so, [cookie, asked]) =>
      Option.match(asked, {
        onNone: () => Effect.succeed(so),
        onSome: (value) => HttpServerResponse.setCookie(so, cookie, value, kept),
      }),
  );
  return Effect.orDie(remembered);
};
