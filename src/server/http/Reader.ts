/**
 * How someone who asks for a page reads: in which language, by the conventions
 * of which place, in what time, and prices in which currency.
 */
import { Array, DateTime, Option, pipe, Predicate, Schema, String } from "effect";
import { Cookies, HttpServerRequest, HttpServerResponse } from "effect/http";

import { NetworkIssueId } from "#domain/Ids";
import { Language } from "#domain/Language";
import { cookieNames, cookieOf, type Preference } from "#domain/Preferences";
import type { Settings } from "#domain/Settings";
import { Mode, type Reading } from "#domain/Site";
import { type CountryCode, CurrencyCode } from "#domain/Text";
import { accepted, languageFor, regionFor } from "#localization/Negotiation";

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

/** The language that a request asks for. */
export const languageOf = (request: HttpServerRequest.HttpServerRequest, otherwise: Language): Language =>
  pipe(
    askedLanguage(request),
    Option.orElse(() => Option.liftPredicate(request.cookies[cookieNames.language], isLanguage)),
    Option.getOrElse(() => languageFor(accepted(request.headers["accept-language"]), otherwise)),
  );

export const readingOf = (
  request: HttpServerRequest.HttpServerRequest,
  settings: Settings,
  account: Preferences | null,
): Reading => {
  const tags = accepted(request.headers["accept-language"]);
  const ownTime = pipe(
    Array.make(account?.timeZone, request.cookies[cookieNames.timeZone]),
    Array.filter(Predicate.isNotNullish),
    Array.findFirst(isZone),
  );
  const language = account?.language ?? languageOf(request, settings.language);
  return {
    language,
    region: account?.region ?? regionFor(tags, language),
    timeZone: Option.getOrElse(ownTime, () => DateTime.zoneToString(settings.timeZone)),
    isOwnTime: Option.isSome(ownTime),
    currency: pipe(
      askedCurrency(request),
      Option.orElse(() => Option.liftPredicate(request.cookies[cookieNames.currency], isCurrency)),
      Option.getOrNull,
    ),
    mode: Option.getOrElse(Option.liftPredicate(request.cookies[cookieNames.mode], isMode), () => "system"),
  };
};

/** The issues of the network whose notices were closed in this browser. */
export const closedIssuesOf = ({ cookies }: HttpServerRequest.HttpServerRequest): ReadonlyArray<NetworkIssueId> =>
  Array.filter(String.split(" ")(cookies[cookieNames.closedIssues] ?? ""), Schema.is(NetworkIssueId));

/** Keeps the language and the currency that a link asked for. */
export const remembering = (
  request: HttpServerRequest.HttpServerRequest,
  response: HttpServerResponse.HttpServerResponse,
): HttpServerResponse.HttpServerResponse => {
  const asked: ReadonlyArray<readonly [Preference, Option.Option<string>]> = [
    ["language", askedLanguage(request)],
    ["currency", askedCurrency(request)],
  ];
  const cookies = Array.flatMap(asked, ([preference, value]) =>
    Option.toArray(Option.map(value, (chosen) => cookieOf(preference, chosen))),
  );
  return HttpServerResponse.updateCookies(response, (kept) =>
    Array.reduce(cookies, kept, (all, cookie) => Cookies.setCookie(all, cookie)),
  );
};
