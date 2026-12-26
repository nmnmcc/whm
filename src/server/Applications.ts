/**
 * wsctl as a provider of OpenID Connect for other programs of the operator. A
 * program sends someone here, who allows it once to learn what it asks for and
 * is sent back with a code. The program changes the code for a token that says
 * who they are, signed with a key of wsctl, and for one with which it asks for
 * more. Of the secrets of programs, of codes and of tokens only digests are
 * kept. A code is good once, and only for the program that asked for it.
 */
import { and, count, desc, eq, gt, gte, inArray, isNotNull, max, sql, sum } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Number, Option, Record, Redacted, Result, Schema, String } from "effect";
import { Digest } from "effect/crypto";
import { Base64, Base64Url } from "effect/encoding";
import { Jwt } from "effect/jose";

import type { UserSession } from "#domain/Access";
import {
  type ApplicationInput,
  type ApplicationView,
  Claims,
  type ConsentView,
  Scope,
  type SignInEnd,
  SignInFailure,
  type SignInsThere,
} from "#domain/Applications";
import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import { ApplicationId, type SecretId, type UserId } from "#domain/Ids";
import { grants } from "#domain/Permission";
import type { Person } from "#domain/Person";
import type { Replacement } from "#domain/Secrets";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import * as Logins from "./Logins.ts";
import { Links } from "./modules/Links.ts";
import { asked, audit, auditPerson, first, known, Office, operation } from "./Operation.ts";
import * as SecondSteps from "./SecondSteps.ts";
import * as Secrets from "./Secrets.ts";
import { isSame } from "./security/Sameness.ts";
import * as Tokens from "./security/Tokens.ts";
import { Vault } from "./security/Vault.ts";
import * as SigningKeys from "./SigningKeys.ts";
import { consentPage, Site } from "./Site.ts";
import { self } from "./Staff.ts";
import { Tallies } from "./Tallies.ts";

const { accessTokens, applicationDays, applications, authorizationCodes, consents, users } = tables;

/** A program changes a code at once. The standard allows ten minutes at most. */
const lifeOfCode = Duration.minutes(2);
/**
 * Who stays signed in at a program for longer is sent here again, which they do
 * not notice while they are signed in.
 */
const lifeOfToken = Duration.hours(1);
/** Long enough to sign in first, and to read what a program wants. */
const lifeOfQuestion = Duration.minutes(30);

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
    id_token_signing_alg_values_supported: [SigningKeys.algorithm],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
    code_challenge_methods_supported: ["S256"],
    prompt_values_supported: ["none", "consent"],
    claims_supported: ["iss", "sub", "aud", "exp", "iat", "nonce", "name", "locale", "email", "email_verified"],
    authorization_response_iss_parameter_supported: true,
    request_parameter_supported: false,
    request_uri_parameter_supported: false,
  };
});

// The programs, as staff set them up.

const views = Effect.fnUntraced(function* (id?: ApplicationId) {
  const { read } = yield* Database;
  const found = yield* read
    .select({ application: applications, people: count(consents.userId) })
    .from(applications)
    .leftJoin(consents, eq(consents.applicationId, applications.id))
    .where(id === undefined ? undefined : eq(applications.id, id))
    .groupBy(applications.id)
    .orderBy(applications.name);
  return Array.map(found, ({ application, people }): ApplicationView => ({
    ...application,
    address: new URL(application.address),
    people,
  }));
});

export const list = views().pipe(Effect.withSpan("Applications.list"));

export const view = Effect.fn("Applications.view")((id: ApplicationId) => asked(first(views(id))));

/** When somebody signed in at each program the last time. */
export const lastSignIns = Effect.gen(function* () {
  const { read } = yield* Database;
  return yield* read
    .select({ of: consents.applicationId, at: max(consents.lastUsedAt) })
    .from(consents)
    .groupBy(consents.applicationId);
});

/** How many of those who signed in last are named. */
const named = 10;

/** How sign-ins at a program went in some days up to today, and whom it knows. */
export const signIns = Effect.fn("Applications.signIns")(function* (id: ApplicationId, days: number) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { permissions } = yield* self;
  const { count: times, day, end, lastAt } = applicationDays;
  const isTheirs = eq(applicationDays.applicationId, id);
  const now = yield* read
    .select({ end, times })
    .from(applicationDays)
    .where(and(isTheirs, eq(day, today)));
  const wrong = yield* read
    .select({ why: end, count: sql`sum(${times})`.mapWith(globalThis.Number), lastAt: max(lastAt) })
    .from(applicationDays)
    .where(and(isTheirs, inArray(end, SignInFailure.literals), gte(day, CalendarDate.addDays(today, 1 - days))))
    .groupBy(end)
    .orderBy(desc(sum(times)));
  const lately = yield* read
    .select({ id: users.id, name: users.name, at: consents.lastUsedAt })
    .from(consents)
    .innerJoin(users, eq(users.id, consents.userId))
    .where(and(eq(consents.applicationId, id), isNotNull(consents.lastUsedAt)))
    .orderBy(desc(consents.lastUsedAt))
    .limit(named);
  const often = (isOne: (one: SignInEnd) => boolean) =>
    Number.sumAll(
      Array.map(
        Array.filter(now, (one) => isOne(one.end)),
        ({ times: some }) => some,
      ),
    );
  return {
    today: { done: often((one) => one === "done"), failed: often(Schema.is(SignInFailure)) },
    failures: Array.flatMap(wrong, ({ lastAt: at, why, ...rest }) =>
      at === null || !Schema.is(SignInFailure)(why) ? [] : [{ ...rest, why, lastAt: at }],
    ),
    lately: grants(permissions, "customers")
      ? Array.flatMap(lately, ({ at, ...person }) => (at === null ? [] : [{ ...person, at }]))
      : null,
    secrets: yield* Secrets.list({ applicationId: id }),
  } satisfies SignInsThere;
});

/**
 * Looks whether the addresses to which people are sent back can be reached, and show a certificate that is valid.
 * What they answer without a code says nothing. Answers whether there was any to look at.
 */
export const check = Effect.fn("Applications.check")(function* (id: ApplicationId) {
  const { returnAddresses } = yield* asked(applicationOf(id));
  const { ask } = yield* Links;
  const addresses = Array.map(returnAddresses, (address) => new URL(address));
  // Without encryption it is on the computer of the browser, where only that can go.
  const away = Array.filter(addresses, ({ protocol }) => protocol === "https:");
  yield* Effect.forEach(away, ask, { discard: true });
  return Array.isReadonlyArrayNonEmpty(away);
});

/** Counts how it ended that a program sent somebody here. */
const ended = (id: ApplicationId, end: SignInEnd) => Tallies.use(({ signIn }) => signIn(id, end));

const stored = (input: ApplicationInput) => ({ ...input, address: input.address.href });

export const add = Effect.fn("Applications.add")(function* (input: ApplicationInput) {
  const writer = yield* Writer;
  yield* SigningKeys.prepare;
  const { digest, token } = yield* Tokens.make;
  const { id } = yield* known(
    first(writer.insert(applications).values(stored(input)).returning({ id: applications.id })),
  );
  yield* Secrets.keep({ applicationId: id }, digest);
  yield* audit({ _tag: "RecordSaved", record: "application", name: input.name });
  return { clientId: id, secret: token };
});

export const edit = Effect.fn("Applications.edit")(function* (id: ApplicationId, input: ApplicationInput) {
  const writer = yield* Writer;
  yield* asked(first(writer.update(applications).set(stored(input)).where(eq(applications.id, id)).returning()));
  yield* audit({ _tag: "RecordSaved", record: "application", name: input.name });
});

/** A program whose secrets are to change, held so that nobody else changes them meanwhile. */
const held = Effect.fnUntraced(function* (id: ApplicationId) {
  const writer = yield* Writer;
  return yield* asked(first(writer.select().from(applications).where(eq(applications.id, id)).for("update")));
});

/** Gives a program a new secret. */
export const replaceSecret = Effect.fn("Applications.replaceSecret")(function* (
  id: ApplicationId,
  replacement: Replacement,
) {
  const { name } = yield* held(id);
  const { digest, token } = yield* Tokens.make;
  yield* Secrets.replace({ applicationId: id }, digest, replacement);
  yield* audit({ _tag: "ApplicationSecretRenewed", name });
  return { clientId: id, secret: token };
});

export const endSecret = Effect.fn("Applications.endSecret")(function* (id: ApplicationId, secret: SecretId) {
  const { name } = yield* held(id);
  yield* Secrets.end({ applicationId: id }, secret);
  yield* audit({ _tag: "RecordSaved", record: "application", name });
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
  if (application === undefined) return yield* unknown;
  if (!Array.contains(application.returnAddresses, asking.redirect_uri)) {
    yield* ended(application.id, "address");
    return yield* unknown;
  }

  const back = (error: string) =>
    Effect.map(backTo(asking.redirect_uri, { error, state: asking.state ?? null }), (url): Authorization => ({
      _tag: "Back",
      url,
    }));
  const wrong = (error: string) => Effect.andThen(ended(application.id, "request"), back(error));
  const scopes = Array.filter(Scope.literals, (scope) => Array.contains(wordsOf(asking.scope), scope));
  const prompts = wordsOf(asking.prompt);
  const isSilent = Array.contains(prompts, "none");
  const challenge = asking.code_challenge ?? null;
  if (asking.request !== undefined) return yield* wrong("request_not_supported");
  if (asking.request_uri !== undefined) return yield* wrong("request_uri_not_supported");
  if (asking.response_type !== "code") return yield* wrong("unsupported_response_type");
  if (!Array.contains(scopes, "openid")) return yield* wrong("invalid_scope");
  const isWellFormed =
    (challenge === null
      ? asking.code_challenge_method === undefined
      : asking.code_challenge_method === "S256" && isProofLike(challenge)) &&
    (!isSilent || prompts.length === 1) &&
    isShort(asking.state) &&
    isShort(asking.nonce);
  if (!isWellFormed) return yield* wrong("invalid_request");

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

/**
 * The question that a browser has brought back, and the program that asked it, if wsctl sealed it, it is not over, and
 * the program still names the address to which it leads. Staff may have taken that away since it was sealed.
 */
const opened = Effect.fnUntraced(function* (request: string) {
  const sealed = Result.getOrUndefined(Base64Url.decode(request));
  const text = sealed === undefined ? Option.none() : yield* Vault.use((vault) => vault.tryOpen("application", sealed));
  const now = yield* DateTime.now;
  const pending = yield* Effect.mapError(
    Effect.fromOption(
      Option.filter(
        Option.flatMap(text, (plain) => Schema.decodeOption(PendingJson)(Redacted.value(plain))),
        ({ until }) => until > now.epochMilliseconds,
      ),
    ),
    () => new NotFound(),
  );
  const application = yield* asked(applicationOf(pending.applicationId));
  return Array.contains(application.returnAddresses, pending.returnAddress)
    ? { pending, application }
    : yield* new NotFound();
});

/** What a program learns of someone, as far as they allowed it. They see the same before they do. */
const claimsOf = (
  user: Pick<typeof users.$inferSelect, "email" | "id" | "language" | "name" | "verifiedAt">,
  scopes: ReadonlyArray<Scope>,
): Claims => ({
  sub: user.id,
  ...(Array.contains(scopes, "profile") ? { name: user.name, locale: user.language } : {}),
  ...(Array.contains(scopes, "email") ? { email: user.email, email_verified: user.verifiedAt !== null } : {}),
});

/** What someone is asked, and whether they have allowed it already. */
export const question = Effect.fn("Applications.question")(function* (request: string, userId: UserId) {
  const { application, pending } = yield* opened(request);
  const { address, name } = application;
  const user = yield* asked(Database.use(({ read }) => read.query.users.findFirst({ where: { id: userId } })));
  return {
    name,
    address: new URL(address),
    claims: claimsOf(user, pending.scopes),
    isAllowed: yield* isAllowed(pending, userId),
  } satisfies ConsentView;
});

/** Lets the program learn what it asked for, and sends them back to it. */
export const allow = Effect.fn("Applications.allow")(function* (request: string, userId: UserId) {
  const writer = yield* Writer;
  const person: Person = { _tag: "User", id: userId };
  const login = yield* Logins.holdProven(person);
  const { settings } = yield* Office;
  // Who still has to set up a second step does that first, here as on the way.
  if (settings.customerSecondStep && !Logins.isTwoStep(login)) return yield* refuse("second_step_missing");
  const { application, pending } = yield* opened(request);
  const { applicationId } = pending;
  const { name } = application;
  const before = yield* consentOf(applicationId, userId);
  const scopes = Array.union(before?.scopes ?? [], pending.scopes);
  if (before === undefined || scopes.length > before.scopes.length) {
    yield* writer
      .insert(consents)
      .values({ applicationId, userId, scopes })
      .onConflictDoUpdate({ target: [consents.applicationId, consents.userId], set: { scopes } });
    yield* auditPerson(person, { _tag: "ApplicationAllowed", name });
    yield* SecondSteps.tell(person, "application_allowed");
  }
  return { url: (yield* grant(pending, userId)).href };
});

/** Sends someone back to the program, which learns that they did not want it. */
export const deny = Effect.fn("Applications.deny")(function* (request: string) {
  const { applicationId, returnAddress, state } = (yield* opened(request)).pending;
  yield* ended(applicationId, "denied");
  return { url: (yield* backTo(returnAddress, { error: "access_denied", state })).href };
});

// What a program asks for afterwards.

const IdToken = Schema.Struct({
  ...Claims.fields,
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

/** The program that has shown one of its secrets, and which of them that was. */
const clientOf = Effect.fnUntraced(function* (credentials: { readonly id: string; readonly secret: string }) {
  const id = Option.getOrUndefined(Schema.decodeOption(ApplicationId)(credentials.id));
  const application = id === undefined ? undefined : yield* applicationOf(id);
  if (application === undefined) return undefined;
  const shown = yield* Tokens.digestOf(Redacted.make(credentials.secret));
  const secret = Option.getOrUndefined(
    Array.findFirst(yield* Secrets.keptFor({ applicationId: application.id }), ({ kept }) => isSame(shown, kept)),
  );
  if (secret !== undefined) return { application, secretId: secret.id };
  yield* ended(application.id, "secret");
  return undefined;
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
  const client = yield* clientOf(credentials);
  if (client === undefined) return yield* fail("invalid_client");
  const { application, secretId } = client;
  if (form.grant_type !== "authorization_code") return yield* fail("unsupported_grant_type");
  if (form.code === undefined || form.redirect_uri === undefined) return yield* fail("invalid_request");
  const code = form.code;
  const outcome = yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const now = yield* DateTime.now;
      yield* Secrets.used(secretId);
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
            ...claimsOf(user, used.scopes),
            iss: yield* issuer,
            aud: application.id,
            iat: seconds,
            exp: seconds + Duration.toSeconds(lifeOfToken),
            ...(used.nonce === null ? {} : { nonce: used.nonce }),
          },
          yield* SigningKeys.signing,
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
  yield* ended(application.id, Result.isSuccess(outcome) ? "done" : "code");
  return outcome;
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
  return Option.map(Option.fromUndefinedOr(found), ({ scopes, user }) => claimsOf(user, scopes));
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
