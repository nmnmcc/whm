/**
 * Asks another service who someone is: by OpenID Connect, or by the API of
 * GitHub, which has only OAuth 2. The browser goes there with a random state,
 * a nonce and the challenge of a verifier (PKCE), and comes back with a code
 * that only wsctl can redeem, with its secret and the verifier.
 *
 * What the service said when it did not do its part is for the operator.
 * Whoever wants to sign in learns only that it failed.
 */
import {
  Array,
  Cache,
  Context,
  Duration,
  Effect,
  Exit,
  Layer,
  Option,
  Predicate,
  Record,
  Redacted,
  Schema,
  Scope,
  String,
} from "effect";
import { Digest, SecureRandom, Signature } from "effect/crypto";
import { Base64Url } from "effect/encoding";
import { HttpClient, HttpClientRequest } from "effect/http";
import { Jwks, Jwt } from "effect/jose";

import type { Refused } from "#domain/Errors";
import { Email } from "#domain/Text";
import type { ProviderKind } from "#domain/Vocabulary";

import { refuse } from "../Ledger.ts";
import { denied, deniedBy } from "../modules/Denied.ts";
import { exchange, Http, isSuccess, json } from "../modules/Http.ts";
import { type ModuleError, refused, unreachable } from "../modules/ModuleError.ts";
import { isSame } from "./Sameness.ts";

/** A service as the operator has set it up. */
export interface Service {
  readonly kind: ProviderKind;
  readonly issuer: string | null;
  readonly clientId: string;
  readonly secret: Redacted.Redacted;
}

/** Someone as the service knows them. */
export interface Account {
  readonly issuer: string;
  /** Who they are there. It never changes, unlike their address. */
  readonly subject: string;
  readonly name: string;
  readonly email: Email | null;
  /** Whether the service has made sure that the address is theirs. */
  readonly isVerified: boolean;
}

/** What binds a visit to the service to the browser that set out, and is kept in it until it comes back. */
export interface Visit {
  readonly state: string;
  readonly nonce: string;
  readonly verifier: Redacted.Redacted;
}

/** Those that wsctl knows by name. Microsoft lets in everybody, unless the operator names a directory of their own. */
const issuers = {
  google: "https://accounts.google.com",
  microsoft: "https://login.microsoftonline.com/common/v2.0",
  github: "https://github.com",
} as const;

export const issuerOf = ({ issuer, kind }: Pick<Service, "issuer" | "kind">): string =>
  kind === "oidc" || (kind === "microsoft" && issuer !== null) ? (issuer ?? "") : issuers[kind];

const github = {
  authorize: "https://github.com/login/oauth/authorize",
  token: "https://github.com/login/oauth/access_token",
  api: "https://api.github.com",
};

/** An address at a service. What is asked there, and what is sent along, is read and answered by nobody on the way. */
const Secure = Schema.String.check(
  Schema.makeFilter((address) => URL.parse(address)?.protocol === "https:", { expected: "an address with https" }),
);

const Discovery = Schema.Struct({
  issuer: Schema.String,
  authorization_endpoint: Secure,
  token_endpoint: Secure,
  jwks_uri: Secure,
  userinfo_endpoint: Schema.optionalKey(Secure),
  token_endpoint_auth_methods_supported: Schema.optionalKey(Schema.Array(Schema.String)),
});
type Discovery = typeof Discovery.Type;

const Token = Schema.RedactedFromValue(Schema.String);
const Tokens = Schema.Struct({ access_token: Token, id_token: Schema.optionalKey(Token) });

/** Some services write the truth as a string. */
const Truth = Schema.Union([Schema.Boolean, Schema.Literals(["true", "false"])]);

/** What a service says of a code that is over, was used before or is made up. GitHub has a word of its own. */
const overs = ["invalid_grant", "bad_verification_code"];

const Person = {
  sub: Schema.String,
  name: Schema.optionalKey(Schema.String),
  given_name: Schema.optionalKey(Schema.String),
  family_name: Schema.optionalKey(Schema.String),
  email: Schema.optionalKey(Schema.String),
  email_verified: Schema.optionalKey(Truth),
};
const Claims = Schema.Struct({
  ...Person,
  iss: Schema.String,
  nonce: Schema.String,
  aud: Schema.Union([Schema.String, Schema.Array(Schema.String)]),
  azp: Schema.optionalKey(Schema.String),
  /** The directory at Microsoft that the person belongs to. */
  tid: Schema.optionalKey(Schema.String),
});
const UserInfo = Schema.Struct(Person);

const GitHubUser = Schema.Struct({ id: Schema.Int, login: Schema.String, name: Schema.NullOr(Schema.String) });
const GitHubEmails = Schema.Array(
  Schema.Struct({ email: Schema.String, primary: Schema.Boolean, verified: Schema.Boolean }),
);

/** The signatures that the services of today use. */
const algorithms = ["RS256", "PS256", "ES256", "ES384", "EdDSA"] as const;

/** What a service has said holds for a while, and that it said nothing does not. */
const remembered = (duration: Duration.Input) =>
  Exit.match({ onFailure: () => Duration.zero, onSuccess: () => duration });

const emailOf = (text: string | undefined) =>
  Option.getOrNull(Option.flatMap(Option.fromUndefinedOr(text), Schema.decodeOption(Email)));

const nameOf = ({ email, family_name, given_name, name }: Partial<typeof UserInfo.Type>): string => {
  const parts = Array.filter([given_name, family_name], Predicate.isNotUndefined);
  return name ?? (Array.isReadonlyArrayNonEmpty(parts) ? Array.join(parts, " ") : (email ?? ""));
};

/** Microsoft describes all of its directories at once, with a place for the one of each person. */
const isDirectories = (issuer: string, described: string): boolean =>
  String.startsWith("https://login.microsoftonline.com/")(issuer) && String.includes("{tenantid}")(described);

/** Some services end their address with a slash and some do not, and the operator may type it either way. */
const withoutSlash = String.replace(/\/$/, "");

export class OpenId extends Context.Service<
  OpenId,
  {
    /** A new visit, and the address of the service to which the browser goes with it. */
    readonly depart: (
      service: Service,
      returnUrl: string,
    ) => Effect.Effect<{ readonly visit: Visit; readonly url: URL }, ModuleError>;
    /** Redeems the code with which the browser came back, and answers who it is. A code that is over is refused, and all else is up to the service. */
    readonly redeem: (
      service: Service,
      returnUrl: string,
      visit: Visit,
      code: Redacted.Redacted,
    ) => Effect.Effect<Account, ModuleError | Refused>;
    /** Whether a service can be found where the operator says it is. */
    readonly check: (service: Pick<Service, "issuer" | "kind">) => Effect.Effect<void, ModuleError>;
  }
>()("wsctl/server/security/OpenId") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const http = yield* Http;
      const random = yield* SecureRandom.SecureRandom;
      const digest = yield* Digest.Digest;
      const scope = yield* Scope.Scope;
      const client = http.verifying;
      const signature = yield* Signature.Signature;

      const get = (address: string) => exchange(client, HttpClientRequest.get(address, { acceptJson: true }));

      const discoveries = yield* Cache.makeWith(
        Effect.fnUntraced(function* (issuer: string) {
          const answer = yield* get(`${withoutSlash(issuer)}/.well-known/openid-configuration`);
          if (!isSuccess(answer)) return yield* unreachable(`${issuer} answered with status ${answer.status}.`);
          const found = yield* json(Discovery)(answer);
          const isFit = withoutSlash(found.issuer) === withoutSlash(issuer) || isDirectories(issuer, found.issuer);
          return isFit ? found : yield* refused(`${issuer} describes another service.`);
        }),
        { capacity: 100, timeToLive: remembered("1 hour") },
      );

      // Every service has its keys, which change now and then.
      const keySets = yield* Cache.makeWith(
        (address: string) =>
          Jwks.makeRemote({ url: address }).pipe(
            Effect.provideService(HttpClient.HttpClient, client),
            Effect.provideService(Scope.Scope, scope),
            Effect.catch(({ message }) => unreachable(message)),
          ),
        { capacity: 100, timeToLive: remembered(Duration.infinity) },
      );

      const randomText = Effect.map(random.randomBytes(32), Base64Url.encode);
      const challengeOf = (verifier: Redacted.Redacted) =>
        Effect.map(
          Effect.orDie(digest.digest(Digest.sha256, new TextEncoder().encode(Redacted.value(verifier)))),
          Base64Url.encode,
        );

      const depart = Effect.fn("OpenId.depart")(function* (service: Service, returnUrl: string) {
        const visit: Visit = {
          state: yield* randomText,
          nonce: yield* randomText,
          verifier: Redacted.make(yield* randomText),
        };
        const isGitHub = service.kind === "github";
        const url = new URL(
          isGitHub ? github.authorize : (yield* Cache.get(discoveries, issuerOf(service))).authorization_endpoint,
        );
        const parameters = {
          response_type: "code",
          client_id: service.clientId,
          redirect_uri: returnUrl,
          scope: isGitHub ? "read:user user:email" : "openid email profile",
          state: visit.state,
          nonce: visit.nonce,
          code_challenge: yield* challengeOf(visit.verifier),
          code_challenge_method: "S256",
        };
        Array.forEach(Record.toEntries(parameters), ([name, value]) => url.searchParams.set(name, value));
        return { visit, url };
      });

      /** Asks for the tokens, with the secret as the service prefers it. */
      const tokensFrom = Effect.fnUntraced(function* (
        address: string,
        service: Service,
        methods: ReadonlyArray<string>,
        parameters: Record.ReadonlyRecord<string, string | Redacted.Redacted>,
      ) {
        const { clientId, secret } = service;
        const isBasic = Array.isReadonlyArrayEmpty(methods) || Array.contains(methods, "client_secret_basic");
        const body = isBasic ? parameters : { ...parameters, client_id: clientId, client_secret: secret };
        const request = HttpClientRequest.post(address, { acceptJson: true }).pipe(
          HttpClientRequest.bodyUrlParams(body),
          isBasic
            ? HttpClientRequest.basicAuth(
                encodeURIComponent(clientId),
                Redacted.make(encodeURIComponent(Redacted.value(secret))),
              )
            : (same) => same,
        );
        const answer = yield* exchange(client, request);
        const no = deniedBy(answer);
        if (isSuccess(answer) && Option.isNone(no)) return yield* json(Tokens)(answer);
        const isOver = Option.exists(no, ({ error }) => Array.contains(overs, error));
        return yield* isOver ? refuse("sign_in_expired") : denied(answer);
      });

      const redeemGitHub = Effect.fnUntraced(function* (
        service: Service,
        returnUrl: string,
        { verifier }: Visit,
        code: Redacted.Redacted,
      ) {
        const { access_token } = yield* tokensFrom(github.token, service, ["client_secret_post"], {
          code,
          redirect_uri: returnUrl,
          code_verifier: verifier,
        });
        const ask = (path: string) =>
          exchange(
            client,
            HttpClientRequest.get(`${github.api}${path}`, { acceptJson: true }).pipe(
              HttpClientRequest.bearerToken(access_token),
              HttpClientRequest.setHeader("user-agent", "wsctl"),
            ),
          );
        const user = yield* Effect.flatMap(ask("/user"), json(GitHubUser));
        const emails = yield* Effect.flatMap(ask("/user/emails"), json(GitHubEmails));
        const primary = Array.findFirst(emails, ({ primary: isPrimary }) => isPrimary);
        return {
          issuer: issuers.github,
          subject: `${user.id}`,
          name: user.name ?? user.login,
          email: emailOf(Option.getOrUndefined(primary)?.email),
          isVerified: Option.exists(primary, ({ verified }) => verified),
        } satisfies Account;
      });

      const redeemOpenId = Effect.fnUntraced(function* (
        service: Service,
        returnUrl: string,
        { nonce, verifier }: Visit,
        code: Redacted.Redacted,
      ) {
        const found: Discovery = yield* Cache.get(discoveries, issuerOf(service));
        const tokens = yield* tokensFrom(
          found.token_endpoint,
          service,
          found.token_endpoint_auth_methods_supported ?? [],
          {
            grant_type: "authorization_code",
            code,
            redirect_uri: returnUrl,
            code_verifier: verifier,
          },
        );
        const shown = tokens.id_token === undefined ? "" : Redacted.value(tokens.id_token);
        if (shown === "" || shown.length > 20_000) return yield* refused("There was no ID token.");
        const keys = yield* Cache.get(keySets, found.jwks_uri);
        const { claims } = yield* Jwt.verifyWithKeySet(Claims, shown, {
          algorithms,
          audience: service.clientId,
          requiredClaims: ["iss", "sub", "aud", "exp", "iat"],
          clockTolerance: "1 minute",
        }).pipe(
          Effect.provideService(Jwks.Jwks, keys),
          Effect.provideService(Signature.Signature, signature),
          Effect.catch(({ message }) => refused(message)),
        );
        // Microsoft has one document for all directories, with a place for the one of the person.
        const issuer = String.replace("{tenantid}", claims.tid ?? "{tenantid}")(found.issuer);
        const audiences = Predicate.isString(claims.aud) ? [claims.aud] : claims.aud;
        const isMeant =
          claims.iss === issuer &&
          isSame(Redacted.make(claims.nonce), Redacted.make(nonce)) &&
          (audiences.length === 1 || claims.azp === service.clientId);
        if (!isMeant) return yield* refused("The ID token was meant for somebody else.");
        // Some services tell the address only when asked.
        const more =
          claims.email === undefined && found.userinfo_endpoint !== undefined
            ? yield* exchange(
                client,
                HttpClientRequest.get(found.userinfo_endpoint, { acceptJson: true }).pipe(
                  HttpClientRequest.bearerToken(tokens.access_token),
                ),
              ).pipe(Effect.flatMap(json(UserInfo)))
            : undefined;
        const person = more?.sub === claims.sub ? { ...claims, ...more } : claims;
        return {
          issuer: claims.iss,
          subject: claims.sub,
          name: nameOf(person),
          email: emailOf(person.email),
          // Microsoft does not make sure that the address in a directory is the person's.
          isVerified: service.kind !== "microsoft" && `${person.email_verified}` === "true",
        } satisfies Account;
      });

      return OpenId.of({
        depart,
        redeem: (service, returnUrl, visit, code) =>
          (service.kind === "github"
            ? redeemGitHub(service, returnUrl, visit, code)
            : redeemOpenId(service, returnUrl, visit, code)
          ).pipe(Effect.withSpan("OpenId.redeem")),
        check: (service) =>
          service.kind === "github" ? Effect.void : Effect.asVoid(Cache.get(discoveries, issuerOf(service))),
      });
    }),
  );
}
