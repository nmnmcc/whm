/**
 * What people can show besides their password: a code of an authenticator, a
 * passkey, or one of the recovery codes for the day on which they have lost
 * both. A passkey that has made sure by itself who holds it also does without
 * the password, as it is two things at once.
 */
import { and, count, eq, gte, inArray, isNotNull, or } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, Predicate, Redacted, Result, Schema, String } from "effect";
import { Base64Url } from "effect/encoding";

import type { Realm } from "#domain/Access";
import type { CodesRenewal, SecondStep, TotpActivation } from "#domain/Credentials";
import type { PasskeyId } from "#domain/Ids";
import {
  type NewPasskey,
  PasskeyAlgorithm,
  type PasskeyCreated,
  type PasskeyOffer,
  type PasskeyProof,
  type PasskeyRequest,
} from "#domain/Passkeys";
import { codesEach } from "#domain/Password";
import type { Person } from "#domain/Person";
import type { SecondStepShares } from "#domain/SecondSteps";
import type { Settings } from "#domain/Settings";
import type { SignInChange, SignInWay } from "#domain/Vocabulary";

import { Arrival } from "./Arrivals.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Guesses from "./Guesses.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Logins from "./Logins.ts";
import { asked, auditPerson, first, inquiry, known, Office, operation } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import * as Totp from "./security/Totp.ts";
import { Vault } from "./security/Vault.ts";
import * as WebAuthn from "./security/WebAuthn.ts";
import * as SignIns from "./SignIns.ts";
import { Site } from "./Site.ts";
import { wordingFor } from "./Wording.ts";

const { passkeys, recoveryCodes, tokens, users } = tables;

/** Whether the operator demands a second step of everyone on a side. */
export const isDemanded = (settings: Settings, realm: Realm): boolean =>
  realm === "staff" ? settings.staffSecondStep : settings.customerSecondStep;

/** What shows that somebody has got in who may be another, or wants not to be noticed. Everybody is told of it. */
const grave: ReadonlyArray<SignInChange> = ["let_in", "notices", "recovery_code_used", "second_steps_removed"];

/** Tells someone what was changed about how they sign in, in case that it was not them. */
export const tell = Effect.fnUntraced(function* (person: Person, change: SignInChange) {
  if (Array.contains(grave, change) || (yield* Logins.wants(person, "change"))) {
    yield* mail({ _tag: "Person", person }, { _tag: "SignInChanged", change });
  }
});

/** How a recovery code is written. Nobody has to tell apart what looks alike, or to mind the hyphens. */
const recoveryCode = Effect.map(Effect.replicateEffect(Tokens.text(4, Tokens.lettersAndDigits), 4), Array.join("-"));
const digestOfCode = (person: Person, code: string) =>
  Tokens.digestOf(Redacted.make(`${person.id} ${String.toLowerCase(String.replaceAll(/[\s-]/g, "")(code))}`));

const drawCodes = Effect.replicateEffect(recoveryCode, codesEach);

/** Has these recovery codes work for someone, and none from before. */
const keepCodes = Effect.fnUntraced(function* (person: Person, codes: ReadonlyArray<string>) {
  const writer = yield* Writer;
  yield* writer.delete(recoveryCodes).where(Logins.isOf(recoveryCodes, person));
  const digests = yield* Effect.forEach(codes, (code) => digestOfCode(person, code));
  yield* writer.insert(recoveryCodes).values(Array.map(digests, (digest) => ({ ...Logins.subjectOf(person), digest })));
});

/** Gives someone recovery codes who had none. */
const giveCodes = Effect.fnUntraced(function* (person: Person) {
  const codes = yield* drawCodes;
  yield* keepCodes(person, codes);
  return Array.map(codes, (code) => Redacted.make(code));
});

/** The recovery codes for someone who had no second step until now, and else none. */
const firstCodes = (login: Logins.Login) => (Logins.isTwoStep(login) ? Effect.succeed([]) : giveCodes(login.person));

/** Recovery codes that somebody was shown, and for whom they are. */
const Proposed = Schema.fromJsonString(
  Schema.Struct({ subject: Schema.String, until: Schema.DateTimeUtcFromString, codes: Schema.Array(Schema.String) }),
);

/** How long somebody has to write down recovery codes. */
const lifeOfProposal = Duration.hours(1);

/**
 * Shows someone other recovery codes, which count once they are kept. What was
 * shown comes back sealed, so that nobody chooses codes of their own.
 */
export const proposeCodes = Effect.fn("SecondSteps.proposeCodes")(function* (person: Person) {
  if (!Logins.isTwoStep(yield* Logins.byPerson(person))) return yield* refuse("second_step_missing");
  const vault = yield* Vault;
  const codes = yield* drawCodes;
  const until = DateTime.addDuration(yield* DateTime.now, lifeOfProposal);
  const text = yield* Effect.orDie(Schema.encodeEffect(Proposed)({ subject: person.id, until, codes }));
  const sealed = yield* vault.seal("recoveryCodes", Redacted.make(text));
  return {
    codes: Array.map(codes, (code) => Redacted.make(code)),
    proposal: Redacted.make(Base64Url.encode(sealed)),
  };
});

/** Has the recovery codes count that someone was shown. A proposal is good once, or codes that were used would work again. */
export const renewCodes = Effect.fn("SecondSteps.renewCodes")(function* (person: Person, { proposal }: CodesRenewal) {
  if (!Logins.isTwoStep(yield* Logins.holdOwn(person))) return yield* refuse("second_step_missing");
  const vault = yield* Vault;
  const { now } = yield* Office;
  const opened = yield* Option.match(Result.getSuccess(Base64Url.decode(Redacted.value(proposal))), {
    onNone: () => Effect.succeed(Option.none<Redacted.Redacted>()),
    onSome: (sealed) => vault.tryOpen("recoveryCodes", sealed),
  });
  const shown = Option.filter(
    Option.flatMap(opened, (text) => Schema.decodeOption(Proposed)(Redacted.value(text))),
    ({ subject, until }) => subject === person.id && DateTime.isGreaterThan(until, now),
  );
  const isGood =
    Option.isSome(shown) &&
    (yield* Logins.burn(person, "recovery_codes", Redacted.value(proposal), Duration.times(lifeOfProposal, 2)));
  if (!isGood) return yield* refuse("recovery_codes_expired");
  yield* keepCodes(person, shown.value.codes);
  yield* auditPerson(person, { _tag: "RecoveryCodesRenewed" });
  return yield* tell(person, "recovery_codes");
});

/**
 * Follows the removal of a second step. Whoever has none left needs no
 * recovery codes either, and cannot do without where the operator demands one.
 */
const removed = Effect.fnUntraced(function* (person: Person) {
  const writer = yield* Writer;
  const { settings } = yield* Office;
  if (Logins.isTwoStep(yield* Logins.byPerson(person))) return undefined;
  if (isDemanded(settings, Logins.realmOf(person))) return yield* refuse("second_step_demanded");
  return yield* writer.delete(recoveryCodes).where(Logins.isOf(recoveryCodes, person));
});

/** Leaves the second steps of someone who are to lose them. Answers whether they were. */
const stay = Effect.fnUntraced(function* (person: Person) {
  if (person._tag === "Admin") return false;
  const writer = yield* Writer;
  yield* writer.delete(tokens).where(and(Logins.isOf(tokens, person), eq(tokens.purpose, "keep")));
  const kept = yield* writer
    .update(users)
    .set({ secondStepsEndAt: null })
    .where(and(eq(users.id, person.id), isNotNull(users.secondStepsEndAt)))
    .returning({ id: users.id });
  return Array.isReadonlyArrayNonEmpty(kept);
});

/** Keeps the second steps of someone that staff wanted to take away. */
export const keep = Effect.fn("SecondSteps.keep")(function* (person: Person) {
  if (yield* stay(person)) yield* auditPerson(person, { _tag: "SecondStepsKept" });
});

/** Does without all second steps of someone who cannot show any of them any more. */
export const removeAll = Effect.fn("SecondSteps.removeAll")(function* (person: Person) {
  const writer = yield* Writer;
  const login = yield* Logins.hold(person);
  yield* stay(person);
  yield* Logins.change(login, Logins.withoutTotp);
  yield* writer.delete(passkeys).where(Logins.isOf(passkeys, person));
  yield* writer.delete(recoveryCodes).where(Logins.isOf(recoveryCodes, person));
  yield* auditPerson(person, { _tag: "SecondStepsRemoved" });
  yield* tell(person, "second_steps_removed");
});

/**
 * Does without the second steps that someone has set up since a moment, as it may have been somebody else. Unlike when
 * they remove one themselves, none may be left where the operator demands one: they are asked for it next.
 */
export const removeSince = Effect.fn("SecondSteps.removeSince")(function* (person: Person, since: DateTime.Utc) {
  const writer = yield* Writer;
  const login = yield* Logins.hold(person);
  const { totpSince } = login;
  if (Predicate.isNotNull(totpSince) && DateTime.isGreaterThanOrEqualTo(totpSince, since)) {
    yield* Logins.change(login, Logins.withoutTotp);
  }
  yield* writer.delete(passkeys).where(and(Logins.isOf(passkeys, person), gte(passkeys.createdAt, since)));
  if (Logins.isTwoStep(yield* Logins.byPerson(person))) return;
  yield* stay(person);
  yield* writer.delete(recoveryCodes).where(Logins.isOf(recoveryCodes, person));
});

/** Longer than a code is valid. */
const lifeOfCode = Duration.minutes(3);

/** A new secret for an authenticator. It counts once a code has shown that it arrived there. */
export const proposeTotp = Effect.fn("SecondSteps.proposeTotp")(function* (person: Person) {
  const login = yield* Logins.byPerson(person);
  yield* Logins.requireProven(login);
  const { email } = login;
  const { settings } = yield* Office;
  const secret = yield* Totp.makeSecret;
  return { secret, uri: Redacted.make(Totp.uri(secret, settings.companyName, email)) };
});

/** Asks for the codes of an authenticator from now on. Answers recovery codes, if there were none. */
export const enableTotp = Effect.fn("SecondSteps.enableTotp")(function* (
  person: Person,
  { code, secret }: TotpActivation,
) {
  const vault = yield* Vault;
  const login = yield* Logins.holdProven(person);
  if (!(yield* Totp.isValid(secret, code))) return yield* refuse("totp_wrong");
  if (!(yield* Logins.burn(person, "totp", Redacted.value(code), lifeOfCode))) return yield* refuse("totp_wrong");
  yield* Logins.change(login, {
    totpSecret: yield* vault.seal("totp", secret),
    totpSince: yield* DateTime.now,
  });
  yield* auditPerson(person, { _tag: "TotpEnabled" });
  yield* tell(person, "authenticator_added");
  return yield* firstCodes(login);
});

export const disableTotp = Effect.fn("SecondSteps.disableTotp")(function* (person: Person) {
  yield* Logins.change(yield* Logins.holdOwn(person), Logins.withoutTotp);
  yield* removed(person);
  yield* auditPerson(person, { _tag: "TotpDisabled" });
  yield* tell(person, "authenticator_removed");
});

/** What a browser is asked to do with a passkey, and for whom: a person, or whoever signs in on a side. */
const Challenge = Schema.fromJsonString(
  Schema.Struct({
    use: Schema.Literals(["add", "enter", "prove"]),
    subject: Schema.String,
    until: Schema.DateTimeUtcFromString,
    /** No two are the same. */
    nonce: Schema.String,
  }),
);
type Use = (typeof Challenge.Type)["use"];

/** How long someone may look for their device. */
const patience = Duration.minutes(5);

/**
 * A challenge for a device. It is sealed, so that nothing has to be kept for
 * strangers who ask for one, and only what a person has shown is remembered.
 */
const challengeFor = Effect.fnUntraced(function* (use: Use, subject: string) {
  const vault = yield* Vault;
  const until = DateTime.addDuration(yield* DateTime.now, patience);
  const nonce = yield* Tokens.text(16, Tokens.lettersAndDigits);
  const text = yield* Effect.orDie(Schema.encodeEffect(Challenge)({ use, subject, until, nonce }));
  return Base64Url.encode(yield* vault.seal("passkey", Redacted.make(text)));
});

const named = (all: Logins.Login["passkeys"]) =>
  Array.map(all, ({ credential }) => ({ type: "public-key" as const, id: Base64Url.encode(credential) }));

/** What a challenge says, if it is one of wsctl's. */
const openChallenge = Effect.fnUntraced(function* (challenge: Uint8Array) {
  const vault = yield* Vault;
  const opened = yield* vault.tryOpen("passkey", challenge);
  return Option.flatMap(opened, (text) => Schema.decodeOption(Challenge)(Redacted.value(text)));
});

/** Whether a challenge is one of wsctl's, for this and not too old. */
const isExpected = Effect.fnUntraced(function* (challenge: Uint8Array, use: Use, subject: string) {
  const now = yield* DateTime.now;
  return Option.exists(
    yield* openChallenge(challenge),
    (found) => found.use === use && found.subject === subject && DateTime.isGreaterThan(found.until, now),
  );
});

const burnChallenge = Effect.fnUntraced(function* (person: Person, challenge: Uint8Array) {
  const isFirst = yield* Logins.burn(person, "passkey", Base64Url.encode(challenge), patience);
  return isFirst ? undefined : yield* refuse("passkey_refused");
});

/** What the browser needs to have a device make a passkey for somebody. */
export const offerTo = Effect.fnUntraced(function* (
  person: Person,
  { email, name, passkeys: existing }: Pick<Logins.Login, "email" | "name" | "passkeys">,
) {
  const { url } = yield* Site;
  const { settings } = yield* Office;
  const offer: PasskeyOffer = {
    challenge: yield* challengeFor("add", person.id),
    rp: { id: url.hostname, name: settings.companyName },
    user: { id: Base64Url.encode(person.id), name: email, displayName: name },
    pubKeyCredParams: Array.map(PasskeyAlgorithm.literals, (alg) => ({ type: "public-key", alg })),
    excludeCredentials: named(existing),
    authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
    attestation: "none",
  };
  return offer;
});

export const proposePasskey = Effect.fn("SecondSteps.proposePasskey")(function* (person: Person) {
  const login = yield* Logins.byPerson(person);
  yield* Logins.requireProven(login);
  return yield* offerTo(person, login);
});

/** The same for somebody who makes an account, and is known by the ID that they get with it. */
export const proposeFirstPasskey = Effect.fn("SecondSteps.proposeFirstPasskey")(function* (token: Redacted.Redacted) {
  const { email, id } = yield* SignIns.newcomer(token);
  return yield* offerTo({ _tag: "User", id }, { email, name: email, passkeys: [] });
});

/** Whom a new passkey was proposed to, by the ID that they get with it. Only `keepPasskey` makes sure that all of it is right. */
export const proposedTo = Effect.fnUntraced(function* (created: PasskeyCreated) {
  const made = yield* WebAuthn.created(yield* Site, created);
  if (Option.isNone(made)) return yield* refuse("passkey_refused");
  const found = yield* openChallenge(made.value.challenge);
  return Option.isNone(found) ? yield* refuse("passkey_refused") : found.value.subject;
});

/** Keeps a passkey that someone's device has made. Answers recovery codes, if there were none. */
export const keepPasskey = Effect.fn("SecondSteps.keepPasskey")(function* (
  person: Person,
  { created, name }: NewPasskey,
) {
  const site = yield* Site;
  const made = yield* WebAuthn.created(site, created);
  if (Option.isNone(made)) return yield* refuse("passkey_refused");
  const { challenge, counter, isVerified } = made.value;
  if (!(yield* isExpected(challenge, "add", person.id))) return yield* refuse("passkey_refused");
  const writer = yield* Writer;
  const login = yield* Logins.holdProven(person);
  yield* burnChallenge(person, challenge);
  const { id: credential, response } = created;
  const { publicKey, publicKeyAlgorithm: algorithm } = response;
  yield* writer
    .insert(passkeys)
    .values({ ...Logins.subjectOf(person), name, algorithm, credential, publicKey, isVerified, counter });
  yield* auditPerson(person, { _tag: "PasskeyAdded", name });
  return yield* firstCodes(login);
});

/** The same for the first one of somebody. Nobody is asked what to call it, so it is known by the device that made it. */
export const keepFirstPasskey = Effect.fnUntraced(function* (person: Person, created: PasskeyCreated) {
  const { settings } = yield* Office;
  const { device } = yield* Arrival;
  const { language } = yield* Logins.byPerson(person);
  const { messages } = wordingFor({ language, region: null, timeZone: null }, settings);
  return yield* keepPasskey(person, { name: messages.device(device), created });
});

/** The same for somebody who signs in already, whom a mail tells of it. */
export const addPasskey = Effect.fn("SecondSteps.addPasskey")((person: Person, passkey: NewPasskey) =>
  Effect.tap(keepPasskey(person, passkey), () => tell(person, "passkey_added")),
);

export const removePasskey = Effect.fn("SecondSteps.removePasskey")(function* (person: Person, id: PasskeyId) {
  const writer = yield* Writer;
  const login = yield* Logins.holdOwn(person);
  const { isVerified, name } = yield* asked(
    first(
      writer
        .delete(passkeys)
        .where(and(eq(passkeys.id, id), Logins.isOf(passkeys, person)))
        .returning({ name: passkeys.name, isVerified: passkeys.isVerified }),
    ),
  );
  if (isVerified) yield* Logins.requireOther(login, "passkey");
  yield* removed(person);
  yield* auditPerson(person, { _tag: "PasskeyRemoved", name });
  yield* tell(person, "passkey_removed");
});

/** Asks for any passkey of somebody who signs in on a side. */
export const requestPasskey = Effect.fn("SecondSteps.requestPasskey")(function* (realm: Realm) {
  const { url } = yield* Site;
  const request: PasskeyRequest = {
    challenge: yield* challengeFor("enter", realm),
    rpId: url.hostname,
    allowCredentials: [],
    userVerification: "required",
  };
  return request;
});

/** With what somebody has shown a second step, and what is written of that. Then it is not lost, and stays, whatever staff were told. */
const settling = <A, E, R>(person: Person, way: SignInWay, settle: Effect.Effect<A, E, R>) => ({
  way,
  settle: Effect.andThen(settle, keep(person)),
});

/** A passkey that a device has shown, and what is to be written once it has let someone in. */
const examined = Effect.fnUntraced(function* (proof: PasskeyProof, use: Use, subjectFor: (person: Person) => string) {
  const { read } = yield* Database;
  const site = yield* Site;
  const passkey = yield* first(read.select().from(passkeys).where(eq(passkeys.credential, proof.id)));
  if (passkey === undefined) return Option.none();
  const { adminId: admin, id, userId: user } = passkey;
  const login = Predicate.isNotNull(admin)
    ? yield* Logins.adminBy({ id: admin })
    : Predicate.isNotNull(user)
      ? yield* Logins.userBy({ id: user })
      : Option.none();
  if (Option.isNone(login)) return Option.none();
  const { person } = login.value;
  const shown = yield* WebAuthn.shown(site, passkey, proof);
  if (Option.isNone(shown)) return Option.none();
  const { challenge, counter, isVerified } = shown.value;
  if (!(yield* isExpected(challenge, use, subjectFor(person)))) return Option.none();
  const settle = Effect.gen(function* () {
    const writer = yield* Writer;
    const { now: lastUsedAt } = yield* Office;
    yield* burnChallenge(person, challenge);
    const used = yield* (
      writer
        .update(passkeys)
        // A key may have learned to ask who holds it only after it was added.
        .set({ counter, lastUsedAt, ...(isVerified ? { isVerified } : {}) })
        .where(and(eq(passkeys.id, id), eq(passkeys.counter, passkey.counter)))
        .returning({ id: passkeys.id })
    );
    // It was removed in the meantime, or its counter says something else by now.
    return Array.isReadonlyArrayEmpty(used) ? yield* refuse("passkey_refused") : undefined;
  });
  return Option.some({ isVerified, login: login.value, ...settling(person, "passkey", settle) });
});

/** Whose passkey it is that somebody signs in with, and nothing else. */
export const ownerOfPasskey = Effect.fn("SecondSteps.ownerOfPasskey")(function* (realm: Realm, proof: PasskeyProof) {
  const found = yield* inquiry(examined(proof, "enter", Logins.realmOf));
  if (Option.isNone(found) || Logins.realmOf(found.value.login.person) !== realm)
    return yield* refuse("passkey_refused");
  // A device that has not made sure who holds it is only one of two things.
  return found.value.isVerified ? found.value : yield* refuse("passkey_alone");
});

/** Looks at a code. Whoever guesses one knows the password already, or reads the mails. */
const checkCode = Effect.fnUntraced(function* (login: Logins.Login, code: string) {
  const { email, person, totpSecret } = login;
  const guess = yield* Guesses.of("second_step", Logins.realmOf(person), email, Option.some(login));
  const tried = yield* Guesses.take(guess);
  const wrong = Effect.andThen(operation(Guesses.noteWrong(guess, tried)), refuse("totp_wrong"));
  const settled = <A, E, R>(way: SignInWay, settle: Effect.Effect<A, E, R>) =>
    settling(person, way, Effect.andThen(settle, Guesses.giveBack(guess)));
  if (/^\d{6}$/.test(code)) {
    const vault = yield* Vault;
    const isRight =
      Predicate.isNotNull(totpSecret) &&
      (yield* Totp.isValid(yield* vault.open("totp", totpSecret), Redacted.make(code)));
    if (!isRight) return yield* wrong;
    const settle = Effect.filterOrElse(
      Logins.burn(person, "totp", code, lifeOfCode),
      (isFirst) => isFirst,
      () => refuse("totp_wrong"),
    );
    return settled("totp", settle);
  }
  const { read } = yield* Database;
  const its = and(eq(recoveryCodes.digest, yield* digestOfCode(person, code)), Logins.isOf(recoveryCodes, person));
  if ((yield* inquiry(read.$count(recoveryCodes, its))) === 0) return yield* wrong;
  const settle = Effect.gen(function* () {
    const writer = yield* Writer;
    const used = yield* writer.delete(recoveryCodes).where(its).returning();
    if (Array.isReadonlyArrayEmpty(used)) return yield* refuse("totp_wrong");
    yield* auditPerson(person, { _tag: "RecoveryCodeUsed" });
    return yield* tell(person, "recovery_code_used");
  });
  return settled("recovery_code", settle);
});

const checkPasskey = Effect.fnUntraced(function* (login: Logins.Login, proof: PasskeyProof) {
  const found = yield* inquiry(examined(proof, "prove", ({ id }) => id));
  if (Option.isSome(found) && found.value.login.person.id === login.person.id) return found.value;
  yield* operation(Guesses.noteWrongStep(login));
  return yield* refuse("passkey_refused");
});

/** What somebody can show besides the first thing. They also have recovery codes for when all of it is lost. */
export const meansOf = ({ passkeys: devices, totpSecret }: Logins.Login) => ({
  hasAuthenticator: Predicate.isNotNull(totpSecret),
  hasPasskeys: Array.isReadonlyArrayNonEmpty(devices),
});

/** Asks for one of the passkeys of somebody who has shown the first thing. */
export const requestProof = Effect.fn("SecondSteps.requestProof")(function* ({
  passkeys: allowed,
  person,
}: Logins.Login) {
  const { url } = yield* Site;
  const request: PasskeyRequest = {
    challenge: yield* challengeFor("prove", person.id),
    rpId: url.hostname,
    allowCredentials: named(allowed),
    userVerification: "preferred",
  };
  return request;
});

/** Looks at what somebody shows besides the first thing. Answers what it was, and what is to be written once they are let in. */
export const prove = Effect.fn("SecondSteps.prove")(function* (login: Logins.Login, shown: SecondStep) {
  const { settle, way } = yield* "passkey" in shown
    ? checkPasskey(login, shown.passkey)
    : checkCode(login, Redacted.value(shown.code));
  return { settle, way };
});

/** What someone can show besides the password. */
export const view = Effect.fn("SecondSteps.view")(function* (person: Person) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { id, name, createdAt, lastUsedAt } = passkeys;
  const { codesLeft } = yield* known(
    first(read.select({ codesLeft: count() }).from(recoveryCodes).where(Logins.isOf(recoveryCodes, person))),
  );
  return {
    passkeys: yield* read
      .select({ id, name, createdAt, lastUsedAt })
      .from(passkeys)
      .where(Logins.isOf(passkeys, person))
      .orderBy(passkeys.id),
    codesLeft,
    isDemanded: isDemanded(settings, Logins.realmOf(person)),
  };
});

/** How many have a second step, as `Logins.isTwoStep` says it of one of them. */
export const shares = Effect.gen(function* () {
  const { read } = yield* Database;
  const { admins } = tables;
  const holding = (whose: typeof passkeys.adminId | typeof passkeys.userId) =>
    read.select({ id: whose }).from(passkeys).where(isNotNull(whose));
  const isThere = eq(admins.disabled, false);
  const ofStaff = or(isNotNull(admins.totpSecret), inArray(admins.id, holding(passkeys.adminId)));
  const ofCustomers = or(isNotNull(users.totpSecret), inArray(users.id, holding(passkeys.userId)));
  return {
    staff: { some: yield* read.$count(admins, and(isThere, ofStaff)), all: yield* read.$count(admins, isThere) },
    customers: { some: yield* read.$count(users, ofCustomers), all: yield* read.$count(users) },
  } satisfies SecondStepShares;
}).pipe(Effect.withSpan("SecondSteps.shares"));
