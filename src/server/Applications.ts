/**
 * wsctl as a provider of OpenID Connect for other programs of the operator. A
 * program sends someone here, who allows it once to learn what it asks for and
 * is sent back with a code. The program changes the code for a token that says
 * who they are, signed with a key of wsctl, and for one with which it asks for
 * more. Of the secrets of programs, of codes and of tokens only digests are
 * kept. A code is good once, and only for the program that asked for it.
 */
import { and, count, eq, gt } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Record, Redacted, Result, Schema, String, Struct } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import { Base64, Base64Url } from "effect/encoding";
import { Jwk, Jwt } from "effect/jose";

import type { UserSession } from "#domain/Access";
import { type ApplicationInput, Scope } from "#domain/Applications";
import { NotFound } from "#domain/Errors";
import { ApplicationId, type UserId } from "#domain/Ids";
import type { Person } from "#domain/Person";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, auditPerson, first, known, operation } from "./Operation.ts";
import * as SecondSteps from "./SecondSteps.ts";
import { isSame } from "./security/Sameness.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";
import { consentPage, Site } from "./Site.ts";

const { accessTokens, applications, authorizationCodes, consents, settings, users } = tables;

/** A program changes a code at once. The standard allows ten minutes at most. */
const lifeOfCode = Duration.minutes(2);
/**
 * Who stays signed in at a program for longer is sent here again, which they do
 * not notice while they are signed in.
 */
const lifeOfToken = Duration.hours(1);
/** Long enough to sign in first, and to read what a program wants. */
const lifeOfQuestion = Duration.minutes(30);

/** What every program understands. */
const algorithm = "RS256";

// Who wsctl is to programs, and where they find it.

/** The address of the installation, without the slash at its end. */
export const issuer = Effect.map(Site, ({ url }) => String.replace(/\/$/, "")(url.href));

/** Where programs find the parts of wsctl that they speak to, below the address of the installation. */
export const paths = {
  discovery: ".well-known/openid-configuration",
  authorize: "oauth/authorize",
  token: "oauth/token",
  userinfo: "oauth/userinfo",
  keys: "oauth/keys",
} as const;

const endpoint = (path: string) => Effect.map(Site, ({ url }) => new URL(path, url).href);

/** What a program learns of wsctl from its address alone. */
export const discovery = Effect.gen(function* () {
  return {
    issuer: yield* issuer,
    authorization_endpoint: yield* endpoint(paths.authorize),
    token_endpoint: yield* endpoint(paths.token),
    userinfo_endpoint: yield* endpoint(paths.userinfo),
    jwks_uri: yield* endpoint(paths.keys),
    scopes_supported: Scope.literals,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: [algorithm],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
    code_challenge_methods_supported: ["S256"],
    prompt_values_supported: ["none", "consent"],
    claims_supported: ["iss", "sub", "aud", "exp", "iat", "nonce", "name", "locale", "email", "email_verified"],
    authorization_response_iss_parameter_supported: true,
    request_parameter_supported: false,
    request_uri_parameter_supported: false,
  };
});

// The key with which wsctl signs.

const keyName = "signing_key";
const StoredKey = Schema.toCodecJson(Schema.Struct({ publicKey: Jwk.PublicJwk, sealed: Schema.Uint8ArrayFromBase64 }));
const PrivateText = Schema.fromJsonString(Jwk.PrivateJwk);

const storedKeys = Effect.gen(function* () {
  const { read } = yield* Database;
  const rows = yield* Effect.orDie(
    read.select({ value: settings.value }).from(settings).where(eq(settings.key, keyName)),
  );
  return yield* Effect.forEach(rows, ({ value }) => Effect.orDie(Schema.decodeEffect(StoredKey)(value)));
});

/** Makes the key the first time that a program is added. Nothing is signed before. */
const haveKey = Effect.gen(function* () {
  if (Array.isReadonlyArrayNonEmpty(yield* storedKeys)) return;
  const kid = Base64Url.encode(yield* SecureRandom.SecureRandom.use((random) => random.randomBytes(16)));
  const { privateKey, publicKey } = yield* Effect.orDie(Jwk.generateKeyPair({ algorithm, kid }));
  const text = yield* Effect.orDie(Schema.encodeEffect(PrivateText)(Redacted.value(privateKey)));
  const sealed = yield* Vault.use((vault) => vault.seal("signing", Redacted.make(text)));
  const value = yield* Effect.orDie(Schema.encodeEffect(StoredKey)({ publicKey, sealed }));
  const writer = yield* Writer;
  yield* writer.insert(settings).values({ key: keyName, value }).onConflictDoNothing();
});

/** What programs check the signatures of wsctl with. */
export const keySet = Effect.map(storedKeys, (stored) => ({ keys: Array.map(stored, ({ publicKey }) => publicKey) }));

const signingKey = Effect.gen(function* () {
  const [stored] = yield* storedKeys;
  if (stored === undefined) return yield* Effect.die("Nothing is signed before a program is added");
  const text = yield* Vault.use((vault) => vault.open("signing", stored.sealed));
  const jwk = yield* Effect.orDie(Schema.decodeEffect(PrivateText)(Redacted.value(text)));
  return yield* Effect.orDie(Jwk.importPrivate(Redacted.make(jwk), algorithm));
});

// The programs, as staff set them up.

export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read
    .select({ application: applications, people: count(consents.userId) })
    .from(applications)
    .leftJoin(consents, eq(consents.applicationId, applications.id))
    .groupBy(applications.id)
    .orderBy(applications.name);
  return Array.map(found, ({ application, people }) => ({
    ...Struct.omit(application, ["digest"]),
    address: new URL(application.address),
    people,
  }));
}).pipe(Effect.withSpan("Applications.list"));

const stored = (input: ApplicationInput) => ({ ...input, address: input.address.href });

export const add = Effect.fn("Applications.add")(function* (input: ApplicationInput) {
  const writer = yield* Writer;
  yield* haveKey;
  const { digest, token } = yield* Tokens.make;
  const { id } = yield* known(
    first(
      writer
        .insert(applications)
        .values({ ...stored(input), digest })
        .returning({ id: applications.id }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "application", name: input.name });
  return { clientId: id, secret: token };
});

export const edit = Effect.fn("Applications.edit")(function* (id: ApplicationId, input: ApplicationInput) {
  const writer = yield* Writer;
  yield* asked(first(writer.update(applications).set(stored(input)).where(eq(applications.id, id)).returning()));
  yield* audit({ _tag: "RecordSaved", record: "application", name: input.name });
});

/** Gives a program a new secret. The one from before does not work any more. */
export const renew = Effect.fn("Applications.renew")(function* (id: ApplicationId) {
  const writer = yield* Writer;
  const { digest, token } = yield* Tokens.make;
  const { name } = yield* asked(
    first(writer.update(applications).set({ digest }).where(eq(applications.id, id)).returning()),
  );
  yield* audit({ _tag: "ApplicationSecretRenewed", name });
  return { clientId: id, secret: token };
});

/** Forgets a program, and what people had allowed it. */
export const remove = Effect.fn("Applications.remove")(function* (id: ApplicationId) {
  const writer = yield* Writer;
  const { name } = yield* asked(first(writer.delete(applications).where(eq(applications.id, id)).returning()));
  yield* audit({ _tag: "RecordDeleted", record: "application", name });
});

// Sending someone here, and back.

/**
 * What a program asks for when it sends someone here. What wsctl does not know it leaves alone, as the standard says.
 */
const Asked = Schema.Struct({
  client_id: Schema.String,
  redirect_uri: Schema.String,
  response_type: Schema.optional(Schema.String),
  scope: Schema.optional(Schema.String),
  state: Schema.optional(Schema.String),
  nonce: Schema.optional(Schema.String),
  code_challenge: Schema.optional(Schema.String),
  code_challenge_method: Schema.optional(Schema.String),
  prompt: Schema.optional(Schema.String),
  request: Schema.optional(Schema.String),
  request_uri: Schema.optional(Schema.String),
});

/** What someone is asked about, sealed while they sign in or decide. */
const Pending = Schema.Struct({
  applicationId: ApplicationId,
  returnAddress: Schema.String,
  scopes: Schema.Array(Scope),
  state: Schema.NullOr(Schema.String),
  nonce: Schema.NullOr(Schema.String),
  challenge: Schema.NullOr(Schema.String),
  /** Whether the program wants them to be asked again. */
  isAskedAgain: Schema.Boolean,
  until: Schema.Int,
});
type Pending = typeof Pending.Type;
const PendingJson = Schema.fromJsonString(Pending);

/** Where a program goes on, or the page that asks someone first. */
export type Authorization = { readonly _tag: "Back"; readonly url: URL } | { readonly _tag: "Ask"; readonly url: URL };

const wordsOf = (text: string | undefined) => Array.filter(String.split(" ")(text ?? ""), String.isNonEmpty);

/** What a program shows later to prove that it asked for the code: 43 to 128 characters, as the standard says. */
const isProofLike = (text: string) => /^[\w.~-]{43,128}$/.test(text);

/** Nothing that a program sends along may make the question too long for an address. */
const isShort = (text: string | undefined) => text === undefined || text.length <= 1000;

const backTo = (returnAddress: string, parameters: Readonly<Record<string, string | null>>) =>
  Effect.map(issuer, (iss) => {
    const url = new URL(returnAddress);
    Array.forEach(Record.toEntries({ ...parameters, iss }), ([name, value]) => {
      if (value !== null) url.searchParams.set(name, value);
    });
    return url;
  });

const applicationOf = (id: ApplicationId) =>
  Database.use(({ read }) => read.query.applications.findFirst({ where: { id } }));

const consentOf = (applicationId: ApplicationId, userId: UserId) =>
  Database.use(({ read }) => read.query.consents.findFirst({ where: { applicationId, userId } }));

/** Whether someone has allowed a program what it asks for now. */
const isAllowed = Effect.fnUntraced(function* (pending: Pending, userId: UserId) {
  const consent = yield* consentOf(pending.applicationId, userId);
  return (
    !pending.isAskedAgain &&
    consent !== undefined &&
    Array.every(pending.scopes, (scope) => Array.contains(consent.scopes, scope))
  );
});

const seal = Effect.fnUntraced(function* (pending: Pending) {
  const text = yield* Effect.orDie(Schema.encodeEffect(PendingJson)(pending));
  const sealed = yield* Vault.use((vault) => vault.seal("application", Redacted.make(text)));
  const page = yield* consentPage(Base64Url.encode(sealed));
  return { _tag: "Ask", url: page } satisfies Authorization;
});

/** Gives a program a code for someone, and sends them back with it. */
const grant = Effect.fnUntraced(function* (pending: Pending, userId: UserId) {
  const writer = yield* Writer;
  const now = yield* DateTime.now;
  const { digest, token } = yield* Tokens.make;
  const { applicationId, challenge, nonce, returnAddress, scopes } = pending;
  yield* writer
    .update(consents)
    .set({ lastUsedAt: now })
    .where(and(eq(consents.applicationId, applicationId), eq(consents.userId, userId)));
  yield* writer.insert(authorizationCodes).values({
    digest,
    applicationId,
    userId,
    scopes,
    returnAddress,
    nonce,
    challenge,
    expiresAt: DateTime.addDuration(now, lifeOfCode),
  });
  return yield* backTo(returnAddress, { code: Redacted.value(token), state: pending.state });
});

/**
 * Answers a program that sends someone here. Until it is sure which program it
 * is and that the address to go back to is its own, nobody is sent anywhere.
 */
export const authorize = Effect.fn("Applications.authorize")(function* (
  parameters: Readonly<Record<string, string>>,
  person: UserSession | null,
) {
  // A program that is not known gets nobody back.
  const unknown = refuse("application_unknown");
  const asking = Option.getOrUndefined(Schema.decodeUnknownOption(Asked)(parameters));
  if (asking === undefined) return yield* unknown;
  const id = Option.getOrUndefined(Schema.decodeOption(ApplicationId)(asking.client_id));
  const application = id === undefined ? undefined : yield* applicationOf(id);
  if (application === undefined || !Array.contains(application.returnAddresses, asking.redirect_uri))
    return yield* unknown;

  const back = (error: string) =>
    Effect.map(backTo(asking.redirect_uri, { error, state: asking.state ?? null }), (url): Authorization => ({
      _tag: "Back",
      url,
    }));
  const scopes = Array.filter(Scope.literals, (scope) => Array.contains(wordsOf(asking.scope), scope));
  const prompts = wordsOf(asking.prompt);
  const isSilent = Array.contains(prompts, "none");
  const challenge = asking.code_challenge ?? null;
  if (asking.request !== undefined) return yield* back("request_not_supported");
  if (asking.request_uri !== undefined) return yield* back("request_uri_not_supported");
  if (asking.response_type !== "code") return yield* back("unsupported_response_type");
  if (!Array.contains(scopes, "openid")) return yield* back("invalid_scope");
  const isWellFormed =
    (challenge === null
      ? asking.code_challenge_method === undefined
      : asking.code_challenge_method === "S256" && isProofLike(challenge)) &&
    (!isSilent || prompts.length === 1) &&
    isShort(asking.state) &&
    isShort(asking.nonce);
  if (!isWellFormed) return yield* back("invalid_request");

  const pending: Pending = {
    applicationId: application.id,
    returnAddress: asking.redirect_uri,
    scopes,
    state: asking.state ?? null,
    nonce: asking.nonce ?? null,
    challenge,
    isAskedAgain: Array.contains(prompts, "consent"),
    until: DateTime.addDuration(yield* DateTime.now, lifeOfQuestion).epochMilliseconds,
  };
  // Who still has to set up a second step does that first, on the way.
  if (person === null || person.needsSecondStep) return isSilent ? yield* back("login_required") : yield* seal(pending);
  if (yield* isAllowed(pending, person.id)) {
    return { _tag: "Back", url: yield* operation(grant(pending, person.id)) } satisfies Authorization;
  }
  return isSilent ? yield* back("consent_required") : yield* seal(pending);
});

/** The question that a browser has brought back, if wsctl sealed it and it is not over. */
const opened = Effect.fnUntraced(function* (request: string) {
  const sealed = Result.getOrUndefined(Base64Url.decode(request));
  const text = sealed === undefined ? Option.none() : yield* Vault.use((vault) => vault.tryOpen("application", sealed));
  const now = yield* DateTime.now;
  const pending = Option.filter(
    Option.flatMap(text, (plain) => Schema.decodeOption(PendingJson)(Redacted.value(plain))),
    ({ until }) => until > now.epochMilliseconds,
  );
  return yield* Effect.mapError(Effect.fromOption(pending), () => new NotFound());
});

/** What someone is asked, and whether they have allowed it already. */
export const question = Effect.fn("Applications.question")(function* (request: string, userId: UserId) {
  const pending = yield* opened(request);
  const { address, name } = yield* asked(applicationOf(pending.applicationId));
  return { name, address: new URL(address), scopes: pending.scopes, isAllowed: yield* isAllowed(pending, userId) };
});

/** Lets the program learn what it asked for, and sends them back to it. */
export const allow = Effect.fn("Applications.allow")(function* (request: string, userId: UserId) {
  const writer = yield* Writer;
  const person: Person = { _tag: "User", id: userId };
  const pending = yield* opened(request);
  const { applicationId } = pending;
  const { name } = yield* asked(applicationOf(applicationId));
  const before = yield* consentOf(applicationId, userId);
  const scopes = Array.union(before?.scopes ?? [], pending.scopes);
  if (before === undefined || scopes.length > before.scopes.length) {
    yield* writer
      .insert(consents)
      .values({ applicationId, userId, scopes })
      .onConflictDoUpdate({ target: [consents.applicationId, consents.userId], set: { scopes } });
    yield* auditPerson(person, { _tag: "ApplicationAllowed", name });
  }
  if (before === undefined) yield* SecondSteps.tell(person, "application_allowed");
  return { url: (yield* grant(pending, userId)).href };
});

/** Sends someone back to the program, which learns that they did not want it. */
export const deny = Effect.fn("Applications.deny")(function* (request: string) {
  const { returnAddress, state } = yield* opened(request);
  return { url: (yield* backTo(returnAddress, { error: "access_denied", state })).href };
});

// What a program asks for afterwards.

/** What a program learns of someone, as far as they allowed it. */
const claimsOf = (
  user: { readonly id: UserId; readonly name: string; readonly email: string; readonly language: string },
  isVerified: boolean,
  scopes: ReadonlyArray<Scope>,
) => ({
  sub: user.id,
  ...(Array.contains(scopes, "profile") ? { name: user.name, locale: user.language } : {}),
  ...(Array.contains(scopes, "email") ? { email: user.email, email_verified: isVerified } : {}),
});

const Claims = {
  sub: Schema.String,
  name: Schema.optionalKey(Schema.String),
  locale: Schema.optionalKey(Schema.String),
  email: Schema.optionalKey(Schema.String),
  email_verified: Schema.optionalKey(Schema.Boolean),
};
export const UserInfo = Schema.Struct(Claims);

const IdToken = Schema.Struct({
  ...Claims,
  iss: Schema.String,
  aud: Schema.String,
  exp: Schema.Int,
  iat: Schema.Int,
  nonce: Schema.optionalKey(Schema.String),
});

/** What the standard says to a program that asked wrongly. */
export type TokenError = "invalid_request" | "invalid_client" | "invalid_grant" | "unsupported_grant_type";

export const TokenAnswer = Schema.Struct({
  access_token: Schema.String,
  token_type: Schema.Literal("Bearer"),
  expires_in: Schema.Int,
  id_token: Schema.String,
  scope: Schema.String,
});

/** What a program sends to change a code. */
const Exchange = Schema.Struct({
  grant_type: Schema.optional(Schema.String),
  code: Schema.optional(Schema.String),
  redirect_uri: Schema.optional(Schema.String),
  code_verifier: Schema.optional(Schema.String),
  client_id: Schema.optional(Schema.String),
  client_secret: Schema.optional(Schema.String),
});

const decoder = new TextDecoder();

/** Who says that they are a program, and the secret that they show: in the header, or else in the form. */
const credentialsOf = (form: typeof Exchange.Type, authorization: string | undefined) => {
  if (authorization === undefined) {
    return form.client_id === undefined || form.client_secret === undefined
      ? undefined
      : { id: form.client_id, secret: form.client_secret };
  }
  const [scheme, encoded = ""] = String.split(" ")(authorization);
  const text = Result.match(Base64.decode(encoded), {
    onFailure: () => "",
    onSuccess: (bytes) => decoder.decode(bytes),
  });
  const colon = Option.getOrUndefined(String.indexOf(":")(text));
  // A program shows itself in one way only.
  return String.toLowerCase(scheme) !== "basic" || colon === undefined || form.client_secret !== undefined
    ? undefined
    : { id: String.slice(0, colon)(text), secret: String.slice(colon + 1)(text) };
};

/** The program that has shown its secret. */
const clientOf = Effect.fnUntraced(function* (credentials: { readonly id: string; readonly secret: string }) {
  const id = Option.getOrUndefined(Schema.decodeOption(ApplicationId)(credentials.id));
  const application = id === undefined ? undefined : yield* applicationOf(id);
  if (application === undefined) return undefined;
  const shown = yield* Tokens.digestOf(Redacted.make(credentials.secret));
  return isSame(shown, application.digest) ? application : undefined;
});

const fail = (error: TokenError) => Effect.succeed(Result.fail(error));

/** Whether what the program shows now belongs to what it showed when it asked for the code. */
const isProven = Effect.fnUntraced(function* (challenge: string | null, verifier: string | undefined) {
  if (challenge === null) return verifier === undefined;
  if (verifier === undefined || !isProofLike(verifier)) return false;
  const hashed = yield* Digest.Digest.use((digest) => digest.digest(Digest.sha256, new TextEncoder().encode(verifier)));
  return isSame(Redacted.make(Base64Url.encode(hashed)), Redacted.make(challenge));
});

/** Changes a code for tokens. Whether the program got it wrong, or the code was used or is over, is not told apart. */
export const exchange = Effect.fn("Applications.exchange")(function* (
  fields: Readonly<Record<string, string>>,
  authorization: string | undefined,
) {
  const form = Option.getOrUndefined(Schema.decodeOption(Exchange)(fields));
  const credentials = form === undefined ? undefined : credentialsOf(form, authorization);
  if (form === undefined || credentials === undefined) return yield* fail("invalid_request");
  const application = yield* clientOf(credentials);
  if (application === undefined) return yield* fail("invalid_client");
  if (form.grant_type !== "authorization_code") return yield* fail("unsupported_grant_type");
  if (form.code === undefined || form.redirect_uri === undefined) return yield* fail("invalid_request");
  const code = form.code;
  return yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const now = yield* DateTime.now;
      const digest = yield* Tokens.digestOf(Redacted.make(code));
      // Deleted on the first try, so that nobody else gets anything with it.
      const used = yield* first(
        writer
          .delete(authorizationCodes)
          .where(and(eq(authorizationCodes.digest, digest), eq(authorizationCodes.applicationId, application.id)))
          .returning(),
      );
      const isGood =
        used !== undefined &&
        DateTime.isGreaterThan(used.expiresAt, now) &&
        used.returnAddress === form.redirect_uri &&
        (yield* isProven(used.challenge, form.code_verifier));
      if (used === undefined || !isGood) return Result.fail<TokenError>("invalid_grant");
      const user = yield* known(first(writer.select().from(users).where(eq(users.id, used.userId))));
      const access = yield* Tokens.make;
      yield* writer.insert(accessTokens).values({
        digest: access.digest,
        applicationId: application.id,
        userId: user.id,
        scopes: used.scopes,
        expiresAt: DateTime.addDuration(now, lifeOfToken),
      });
      const seconds = Math.floor(now.epochMilliseconds / 1000);
      const idToken = yield* Effect.orDie(
        Jwt.sign(
          IdToken,
          {
            ...claimsOf(user, user.verifiedAt !== null, used.scopes),
            iss: yield* issuer,
            aud: application.id,
            iat: seconds,
            exp: seconds + Duration.toSeconds(lifeOfToken),
            ...(used.nonce === null ? {} : { nonce: used.nonce }),
          },
          yield* signingKey,
        ),
      );
      return Result.succeed({
        access_token: Redacted.value(access.token),
        token_type: "Bearer" as const,
        expires_in: Duration.toSeconds(lifeOfToken),
        id_token: Redacted.value(idToken),
        scope: Array.join(used.scopes, " "),
      });
    }),
  );
});

/** What a program learns with a token that has not run out. */
export const userinfo = Effect.fn("Applications.userinfo")(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const digest = yield* Tokens.digestOf(token);
  const found = yield* first(
    read
      .select({ scopes: accessTokens.scopes, user: users })
      .from(accessTokens)
      .innerJoin(users, eq(users.id, accessTokens.userId))
      .where(and(eq(accessTokens.digest, digest), gt(accessTokens.expiresAt, yield* DateTime.now))),
  );
  return Option.map(Option.fromUndefinedOr(found), ({ scopes, user }) =>
    claimsOf(user, user.verifiedAt !== null, scopes),
  );
});

// What someone has allowed.

export const allowed = Effect.fn("Applications.allowed")(function* (userId: UserId) {
  const { read } = yield* Database;
  const found = yield* read
    .select({
      id: applications.id,
      name: applications.name,
      address: applications.address,
      scopes: consents.scopes,
      allowedAt: consents.createdAt,
      lastUsedAt: consents.lastUsedAt,
    })
    .from(consents)
    .innerJoin(applications, eq(applications.id, consents.applicationId))
    .where(eq(consents.userId, userId))
    .orderBy(applications.name);
  return Array.map(found, (application) => ({ ...application, address: new URL(application.address) }));
});

/** Withdraws what someone had allowed a program. Its tokens do not work any more. */
export const withdraw = Effect.fn("Applications.withdraw")(function* (userId: UserId, id: ApplicationId) {
  const writer = yield* Writer;
  yield* asked(
    first(
      writer
        .delete(consents)
        .where(and(eq(consents.applicationId, id), eq(consents.userId, userId)))
        .returning(),
    ),
  );
  const { name } = yield* known(applicationOf(id));
  yield* auditPerson({ _tag: "User", id: userId }, { _tag: "ApplicationWithdrawn", name });
});
