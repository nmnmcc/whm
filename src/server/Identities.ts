/**
 * Signing in with an account at another service. Whoever sets out gets a
 * sealed note in a cookie, which binds the visit to the browser, and comes
 * back with it. Someone signs in only with an account there that they have
 * connected to themselves here: an address that is the same is not enough,
 * as not every service makes sure that it is the person's.
 */
import { and, count, eq } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Predicate, Redacted, Result, Schema, Struct } from "effect";
import { Base64Url } from "effect/encoding";

import { CustomerRoute } from "#customer/routes";
import { NotFound } from "#domain/Errors";
import type { NewcomerRegistration, ProviderEdit, ProviderInput, ProvenStep, Return } from "#domain/Identities";
import { IdentityProviderId, UserId } from "#domain/Ids";
import type { Person } from "#domain/Person";
import { Email, Slug } from "#domain/Text";

import * as Accounts from "./Accounts.ts";
import { Actor, asThemselves, columns } from "./Actor.ts";
import * as ConnectionTests from "./ConnectionTests.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import * as Logins from "./Logins.ts";
import { asked, audit, auditPerson, first, inquiry, Office, operation } from "./Operation.ts";
import * as SecondSteps from "./SecondSteps.ts";
import { changedSecret } from "./security/Kept.ts";
import { OpenId } from "./security/OpenId.ts";
import { Vault } from "./security/Vault.ts";
import * as Sessions from "./Sessions.ts";
import * as Site from "./Site.ts";

const { identities, identityProviders } = tables;

/** Long enough to sign in at the service, and short enough that a forgotten note is of no use. */
const journey = Duration.minutes(15);

/** Where someone is on the way: at the service, or back from it with what it told. */
const Stage = Schema.TaggedUnion({
  Away: {
    slug: Slug,
    state: Schema.String,
    nonce: Schema.String,
    verifier: Schema.RedactedFromValue(Schema.String),
    next: Schema.String,
    /** Who connects the account there to themselves. Nobody, if someone signs in with it. */
    userId: Schema.NullOr(UserId),
    until: Schema.Int,
  },
  Back: {
    providerId: IdentityProviderId,
    provider: Schema.String,
    issuer: Schema.String,
    subject: Schema.String,
    name: Schema.String,
    email: Schema.NullOr(Email),
    isVerified: Schema.Boolean,
    next: Schema.String,
    /** Who still has to show the second step. Nobody, if they are new here. */
    userId: Schema.NullOr(UserId),
    until: Schema.Int,
  },
});
type Stage = typeof Stage.Type;
const StageJson = Schema.fromJsonString(Stage);

const seal = Effect.fnUntraced(function* (stage: Stage) {
  const text = yield* Effect.orDie(Schema.encodeEffect(StageJson)(stage));
  return Base64Url.encode(yield* Vault.use((vault) => vault.seal("elsewhere", Redacted.make(text))));
});

/** The stage that a browser has brought, if it is one that wsctl made and not yet over. */
const open = Effect.fnUntraced(function* (note: string | null) {
  const now = yield* DateTime.now;
  const sealed = Option.getOrNull(
    Option.flatMap(Option.fromNullOr(note), (text) => Result.getSuccess(Base64Url.decode(text))),
  );
  const opened = Predicate.isNull(sealed)
    ? Option.none()
    : yield* Vault.use((vault) => vault.tryOpen("elsewhere", sealed));
  const stage = Option.flatMap(opened, (text) => Schema.decodeOption(StageJson)(Redacted.value(text)));
  return yield* Option.match(
    Option.filter(stage, ({ until }) => until > now.epochMilliseconds),
    {
      onNone: () => refuse("elsewhere_expired"),
      onSome: Effect.succeed,
    },
  );
});

const until = Effect.map(DateTime.now, (now) => DateTime.addDuration(now, journey).epochMilliseconds);

/** Where a service sends people back to. It has to know it beforehand. */
export const returnUrlOf = (slug: Slug) => Effect.map(Site.signInReturnPage(slug), ({ href }) => href);

// The services, as staff set them up.

export const providers = Effect.gen(function* () {
  const { read } = yield* Database;
  const found = yield* read
    .select({ provider: identityProviders, people: count(identities.userId) })
    .from(identityProviders)
    .leftJoin(identities, eq(identities.providerId, identityProviders.id))
    .groupBy(identityProviders.id)
    .orderBy(identityProviders.name);
  return yield* Effect.forEach(found, ({ people, provider }) =>
    Effect.map(returnUrlOf(provider.slug), (returnUrl) => ({
      ...Struct.omit(provider, ["secret"]),
      issuer: Predicate.isNull(provider.issuer) ? null : new URL(provider.issuer),
      returnUrl,
      people,
    })),
  );
}).pipe(Effect.withSpan("Identities.providers"));

export const providerOf = Effect.fn("Identities.providerOf")(function* (id: IdentityProviderId) {
  const found = Array.findFirst(yield* providers, (one) => one.id === id);
  return yield* Effect.fromOption(found, () => new NotFound());
});

/** Those with which customers sign in, as the pages offer them. */
export const offered = Database.use(({ read }) =>
  read.query.identityProviders.findMany({
    where: { enabled: true },
    columns: { slug: true, name: true },
    orderBy: { name: "asc" },
  }),
).pipe(Effect.withSpan("Identities.offered"));

/** Makes sure that a service is where the operator says. That takes the network, so it comes before the operation. */
const located = Effect.fnUntraced(function* <A extends ProviderEdit>(input: A) {
  const issuer = input.issuer?.href ?? null;
  const [took] = yield* Effect.timed(OpenId.use((openId) => openId.check({ kind: input.kind, issuer })));
  return { took, provider: { ...input, issuer } };
});

/** Looks once more whether a service is where the operator says. */
export const check = Effect.fn("Identities.check")(function* (id: IdentityProviderId) {
  const { read } = yield* Database;
  const service = yield* asked(
    read.query.identityProviders.findFirst({ where: { id }, columns: { kind: true, issuer: true } }),
  );
  yield* OpenId.use((openId) => openId.check(service));
});

export const addProvider = Effect.fn("Identities.addProvider")(function* (input: ProviderInput) {
  const { provider, took } = yield* located(input);
  const { secret, ...values } = provider;
  return yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const sealed = yield* Vault.use((vault) => vault.seal("provider", secret));
      const { id } = yield* asked(
        first(
          writer
            .insert(identityProviders)
            .values({ ...values, secret: sealed })
            .returning(),
        ),
      );
      yield* audit({ _tag: "RecordSaved", record: "identity_provider", name: values.name });
      yield* ConnectionTests.keep({ _tag: "SignIn", id }, null, took);
      return id;
    }),
  );
});

export const editProvider = Effect.fn("Identities.editProvider")(function* (
  id: IdentityProviderId,
  input: ProviderEdit,
) {
  const { provider, took } = yield* located(input);
  const { secret, ...values } = provider;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const before = yield* asked(
        first(writer.select().from(identityProviders).where(eq(identityProviders.id, id)).for("update")),
      );
      const isSamePlace = before.kind === values.kind && before.issuer === values.issuer;
      const changed = yield* changedSecret("provider", secret, isSamePlace);
      yield* writer
        .update(identityProviders)
        .set({ ...values, ...changed })
        .where(eq(identityProviders.id, id));
      yield* audit({ _tag: "RecordSaved", record: "identity_provider", name: values.name });
      yield* ConnectionTests.keep({ _tag: "SignIn", id }, null, took);
    }),
  );
});

/** Forgets a service, and every account there that people had connected. */
export const removeProvider = Effect.fn("Identities.removeProvider")(function* (id: IdentityProviderId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(identityProviders).where(eq(identityProviders.id, id)).returning()),
  );
  yield* audit({ _tag: "RecordDeleted", record: "identity_provider", name });
});

// The way there and back.

const providerBy = Effect.fnUntraced(function* (where: { readonly slug: Slug } | { readonly id: IdentityProviderId }) {
  const { read } = yield* Database;
  const found = yield* asked(read.query.identityProviders.findFirst({ where: { ...where, enabled: true } }));
  return { ...found, secret: yield* Vault.use((vault) => vault.open("provider", found.secret)) };
});

const visits: Limits.Limit = { limit: 30, window: "15 minutes" };

/** Sends the browser to the service. Answers its address there, and the note that the browser keeps meanwhile. */
const depart = Effect.fnUntraced(function* (slug: Slug, next: string, userId: UserId | null) {
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["elsewhere", Limits.visitorOf(ip)], visits);
  const service = yield* inquiry(providerBy({ slug }));
  const returnUrl = yield* returnUrlOf(slug);
  const { url, visit } = yield* OpenId.use((openId) => openId.depart(service, returnUrl));
  const note = yield* seal({ _tag: "Away", slug, ...visit, next, userId, until: yield* until });
  return { url: url.href, note };
});

/** For whoever wants to sign in with the service, or make an account with it. */
export const setOut = Effect.fn("Identities.setOut")(function* (slug: Slug, next: string) {
  return yield* inquiry(Effect.suspend(() => depart(slug, next, null)));
});

/** For someone who connects an account there to themselves. */
export const setOutToConnect = Effect.fn("Identities.setOutToConnect")((userId: UserId, slug: Slug) =>
  inquiry(depart(slug, CustomerRoute.Security.href(), userId)),
);

type Back = Omit<Extract<Stage, { readonly _tag: "Back" }>, "_tag" | "userId" | "until">;

const steps: Limits.Limit = { limit: 10, window: "15 minutes" };

/**
 * Signs in someone who has shown who they are at the service, unless they
 * still have to show their second step. Answers what came of it, the note
 * that the browser keeps until then, and the token of the session.
 */
const proceed = Effect.fnUntraced(function* (userId: UserId, back: Back, shown: ProvenStep, validUntil: number) {
  const { ip } = columns(yield* Actor);
  const person: Person = { _tag: "User", id: userId };
  const login = yield* inquiry(Logins.byPerson(person));
  const answer = yield* SecondSteps.check(login, shown).pipe(asThemselves(person, ip));
  if (answer._tag === "SecondStep") {
    const note = yield* seal({ _tag: "Back", ...back, userId, until: validUntil });
    return { answer, note, token: null };
  }
  const token = yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { now } = yield* Office;
      yield* answer.settle;
      const used = yield* first(
        writer
          .update(identities)
          .set({ lastUsedAt: now })
          .where(
            and(
              eq(identities.providerId, back.providerId),
              eq(identities.issuer, back.issuer),
              eq(identities.subject, back.subject),
              eq(identities.userId, userId),
            ),
          )
          .returning(),
      );
      // It may have been disconnected since the service has told of it.
      return used === undefined ? yield* refuse("elsewhere_expired") : yield* Sessions.begin(person);
    }),
  ).pipe(asThemselves(person, ip));
  return { answer: { _tag: "Entered", next: back.next } as const, note: null, token };
});

/** Connects an account at the service to someone. */
const connect = Effect.fnUntraced(function* (userId: UserId, { email, issuer, provider, providerId, subject }: Back) {
  const writer = yield* Writer;
  yield* writer.insert(identities).values({ providerId, issuer, subject, userId, email });
  yield* auditPerson({ _tag: "User", id: userId }, { _tag: "IdentityConnected", name: provider });
});

/** Takes what the service tells of whoever comes back from it. */
export const arrive = Effect.fn("Identities.arrive")(function* (
  note: string | null,
  slug: Slug,
  { code, state }: Return,
  signedIn: UserId | null,
) {
  const { read } = yield* Database;
  const { ip } = columns(yield* Actor);
  const away = yield* inquiry(open(note));
  if (away._tag !== "Away" || away.slug !== slug || away.state !== state) return yield* refuse("elsewhere_expired");
  const service = yield* inquiry(providerBy({ slug }));
  const returnUrl = yield* returnUrlOf(slug);
  const account = yield* OpenId.use((openId) => openId.redeem(service, returnUrl, away, code));
  const back: Back = { providerId: service.id, provider: service.name, ...account, next: away.next };
  if (Predicate.isNotNull(away.userId)) {
    // What one person set out for, nobody else connects to themselves.
    if (signedIn !== away.userId) return yield* refuse("elsewhere_expired");
    const person: Person = { _tag: "User", id: away.userId };
    yield* operation(Effect.andThen(connect(away.userId, back), SecondSteps.tell(person, "identity_added"))).pipe(
      asThemselves(person, ip),
    );
    return { answer: { _tag: "Entered", next: away.next } as const, note: null, token: null };
  }
  const known = yield* inquiry(
    read.query.identities.findFirst({
      where: { providerId: service.id, issuer: account.issuer, subject: account.subject },
    }),
  );
  if (known === undefined) {
    const newcomer = yield* seal({ _tag: "Back", ...back, userId: null, until: yield* until });
    return { answer: { _tag: "Unknown", next: back.next } as const, note: newcomer, token: null };
  }
  return yield* proceed(known.userId, back, { code: null }, yield* until);
});

/** Signs in someone who is back from the service, with their second step. */
export const prove = Effect.fn("Identities.prove")(function* (note: string | null, shown: ProvenStep) {
  const back = yield* inquiry(open(note));
  if (back._tag !== "Back" || Predicate.isNull(back.userId)) return yield* refuse("elsewhere_expired");
  yield* Limits.allow(["elsewhere step", back.userId], steps);
  const { _tag: _, until: validUntil, userId, ...told } = back;
  return yield* proceed(userId, told, shown, validUntil);
});

/** Whoever has come back from the service and is new here, as the note of their browser says it. */
export const newHere = Effect.fn("Identities.newHere")(function* (note: string | null) {
  const back = yield* open(note);
  return back._tag === "Back" && Predicate.isNull(back.userId) ? back : yield* refuse("elsewhere_expired");
});

/** What the service has told of them, as they make an account with it. */
export const newcomer = (note: string | null) =>
  Effect.map(newHere(note), ({ email, name, next, provider }) => ({ provider, name, email, next }));

/** Makes an account for them, with which they sign in at the service. */
export const welcome = Effect.fn("Identities.welcome")(function* (
  back: Effect.Success<ReturnType<typeof newHere>>,
  values: NewcomerRegistration,
) {
  const { ip } = columns(yield* Actor);
  const { now } = yield* Office;
  // The service has shown that the address is theirs, if it is still the same.
  const isReached = back.isVerified && back.email === values.email;
  const made = yield* Accounts.welcome(values, { passwordHash: null, verifiedAt: isReached ? now : null });
  yield* connect(made.person.id, back).pipe(asThemselves(made.person, ip));
  return made;
});

/** Makes an account for someone who is back from the service, and signs them in. Answers the token of the session. */
export const register = Effect.fn("Identities.register")(function* (note: string | null, values: NewcomerRegistration) {
  const back = yield* inquiry(newHere(note));
  yield* Accounts.admit(values.email);
  return yield* operation(
    Effect.gen(function* () {
      const { person } = yield* welcome(back, values);
      return { token: yield* Sessions.begin(person), next: back.next };
    }),
  );
});

/** The accounts elsewhere that someone has connected to themselves. */
export const own = Effect.fn("Identities.own")(function* (userId: UserId) {
  const { read } = yield* Database;
  return yield* read
    .select({
      slug: identityProviders.slug,
      name: identityProviders.name,
      email: identities.email,
      createdAt: identities.createdAt,
      lastUsedAt: identities.lastUsedAt,
    })
    .from(identities)
    .innerJoin(identityProviders, eq(identityProviders.id, identities.providerId))
    .where(eq(identities.userId, userId))
    .orderBy(identityProviders.name);
});

/** Disconnects an account at a service from someone, who signs in otherwise from then on. */
export const disconnect = Effect.fn("Identities.disconnect")(function* (userId: UserId, slug: Slug) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const person: Person = { _tag: "User", id: userId };
  const provider = yield* asked(read.query.identityProviders.findFirst({ where: { slug } }));
  yield* asked(
    first(
      writer
        .delete(identities)
        .where(and(eq(identities.providerId, provider.id), eq(identities.userId, userId)))
        .returning(),
    ),
  );
  yield* auditPerson(person, { _tag: "IdentityDisconnected", name: provider.name });
  yield* SecondSteps.tell(person, "identity_removed");
});
