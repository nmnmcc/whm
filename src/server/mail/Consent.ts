/**
 * The consent with which services such as Google and Microsoft let a program
 * into a mailbox (OAuth 2 of RFC 6749, with the proof of RFC 7636). Whoever
 * the mailbox belongs to signs in at the service and comes back with a code.
 * For that wsctl gets a token, which soon ends, and another that renews it.
 */
import { Array, DateTime, Duration, Effect, Match, Option, Predicate, Record, Redacted, Schema, String } from "effect";
import { HttpClientRequest, Url } from "effect/http";

import type { ByConsent } from "#domain/MailAccounts";
import type { Email } from "#domain/Text";

import { exchange, Http, isSuccess, json } from "../modules/Http.ts";
import { refused, unreachable } from "../modules/ModuleError.ts";

/** What a consent brings. It is stored sealed. */
export const Grant = Schema.Struct({
  token: Schema.RedactedFromValue(Schema.String),
  /** When the token ends. */
  until: Schema.DateTimeUtcFromString,
  renewal: Schema.RedactedFromValue(Schema.String),
});
export type Grant = typeof Grant.Type;

interface Authority {
  readonly authorizeUrl: URL;
  readonly tokenUrl: URL;
  /** What wsctl asks for: to read and to send mails, also when nobody is there. */
  readonly scope: string;
  /** What else the service wants to be told. */
  readonly more: Readonly<Record<string, string>>;
}

const microsoft = "https://login.microsoftonline.com";

const authorityOf = Match.type<ByConsent>().pipe(
  Match.withReturnType<Authority>(),
  Match.tagsExhaustive({
    Google: () => ({
      authorizeUrl: new URL("https://accounts.google.com/o/oauth2/v2/auth"),
      tokenUrl: new URL("https://oauth2.googleapis.com/token"),
      scope: "https://mail.google.com/",
      // Without these, the consent ends with its first token.
      more: { access_type: "offline", prompt: "consent" },
    }),
    Microsoft: ({ tenant }) => ({
      authorizeUrl: new URL(`/${encodeURIComponent(tenant)}/oauth2/v2.0/authorize`, microsoft),
      tokenUrl: new URL(`/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, microsoft),
      scope: "offline_access https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send",
      more: { prompt: "login" },
    }),
    Consent: ({ authorizeUrl, scope, tokenUrl }) => ({ authorizeUrl, tokenUrl, scope, more: {} }),
  }),
);

/**
 * Where someone signs in and consents. `state` comes back with them, and `challenge` shows later that wsctl has asked.
 */
export const request = (
  service: ByConsent,
  address: Email,
  parameters: { readonly state: string; readonly challenge: string; readonly returnTo: URL },
): URL => {
  const { authorizeUrl, more, scope } = authorityOf(service);
  return Url.setUrlParams(authorizeUrl, {
    ...Record.fromEntries(authorizeUrl.searchParams),
    response_type: "code",
    client_id: service.clientId,
    redirect_uri: parameters.returnTo.href,
    scope,
    state: parameters.state,
    code_challenge: parameters.challenge,
    code_challenge_method: "S256",
    login_hint: address,
    ...more,
  });
};

const Answered = Schema.Struct({
  access_token: Schema.RedactedFromValue(Schema.NonEmptyString),
  expires_in: Schema.optionalKey(Schema.Finite),
  /** Some give a new one each time, and the one before ends. */
  refresh_token: Schema.optionalKey(Schema.RedactedFromValue(Schema.NonEmptyString)),
});

const Denied = Schema.fromJsonString(
  Schema.Struct({ error: Schema.String, error_description: Schema.optionalKey(Schema.String) }),
);

const firstLine = (text: string): string => Array.join(Array.take(String.split(text, /\r?\n/), 1), "");

/** Asks for tokens. What the service says is told to staff, and has none of them. */
const ask = Effect.fnUntraced(function* (
  service: ByConsent,
  secret: Redacted.Redacted,
  parameters: Readonly<Record<string, string>>,
) {
  const { verifying } = yield* Http;
  const answer = yield* exchange(
    verifying,
    HttpClientRequest.post(authorityOf(service).tokenUrl).pipe(
      HttpClientRequest.acceptJson,
      HttpClientRequest.bodyUrlParams({
        ...parameters,
        client_id: service.clientId,
        client_secret: Redacted.value(secret),
      }),
    ),
  );
  if (isSuccess(answer)) return yield* json(Answered)(answer);
  const said = Schema.decodeOption(Denied)(answer.text);
  const detail = Option.match(said, {
    onNone: () => `The service answered with status ${answer.status}.`,
    onSome: ({ error, error_description }) => firstLine(error_description ?? error),
  });
  return yield* answer.status >= 500 || answer.status === 429 ? unreachable(detail) : refused(detail);
});

/** A token that does not say how long it is good for is not used for long. */
const grantOf = ({ access_token: token, expires_in = 300 }: typeof Answered.Type, renewal: Redacted.Redacted) =>
  Effect.map(DateTime.now, (now): Grant => ({
    token,
    renewal,
    until: DateTime.addDuration(now, Duration.seconds(expires_in)),
  }));

/** Gets the tokens for the code with which somebody has come back. */
export const obtain = Effect.fn("Consent.obtain")(function* (
  service: ByConsent,
  secret: Redacted.Redacted,
  { code, returnTo, verifier }: { readonly code: string; readonly verifier: Redacted.Redacted; readonly returnTo: URL },
) {
  const answered = yield* ask(service, secret, {
    grant_type: "authorization_code",
    code,
    redirect_uri: returnTo.href,
    code_verifier: Redacted.value(verifier),
  });
  const renewal = answered.refresh_token;
  if (Predicate.isUndefined(renewal)) return yield* refused("The service gave no token that can be renewed.");
  return yield* grantOf(answered, renewal);
});

/** Gets a new token, as the last one has ended or is about to. */
export const renew = Effect.fn("Consent.renew")(function* (
  service: ByConsent,
  secret: Redacted.Redacted,
  { renewal }: Grant,
) {
  const answered = yield* ask(service, secret, {
    grant_type: "refresh_token",
    refresh_token: Redacted.value(renewal),
  });
  return yield* grantOf(answered, answered.refresh_token ?? renewal);
});

/** Whether a token can be used for the work that is about to begin. */
export const isFresh = ({ until }: Grant, now: DateTime.Utc): boolean =>
  DateTime.isGreaterThan(until, DateTime.addDuration(now, Duration.minutes(2)));
